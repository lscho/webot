import { executeToolFixture } from '@webot/tool-testkit'
import * as NativeToolExecutor from '@webot/tool-executor-native'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { unsupportedModel, provideWorkingDirectoryFixture, unsupportedInbox } from '@webot/agent-loop-testkit'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import { Context } from '@webot/cordis'
import Loader from '@webot/cordis-plugin-loader'
import Include from '@webot/cordis-plugin-include'
import { brandString } from '@webot/brand'
import type { ToolCallId } from '@webot/llm'
import { Session, type SessionId } from '@webot/session'
import AgentRegistry from '@webot/agent'
import type { Agent } from '@webot/agent'
import SystemPrompt from '@webot/system-prompt'
import ToolRuntime from '@webot/tools'
import TerminalSessionService from '@webot/terminal'
import SandboxProvider from '@webot/sandbox'
import type { ConfinedArgv, SandboxPolicy } from '@webot/sandbox'
import SandboxPolicyService from '@webot/sandbox-policy'
import SessionProjectionRegistry from '@webot/session-projection'
import LocalSubprocessRuntime from '@webot/subprocess-local'
import * as TerminalLocal from '@webot/terminal-bash'
import * as ToolPty from '@webot/tool-terminal'

let root: string | undefined
let context: Context | undefined

afterEach(async () => {
  await context?.fiber.dispose()
  context = undefined
  if (root !== undefined) await rm(root, { recursive: true, force: true })
  root = undefined
})

class PassthroughSandbox extends SandboxProvider {
  async confine(argv: readonly string[], _policy: SandboxPolicy): Promise<ConfinedArgv> {
    return { argv: [...argv], enforcement: 'full', denialSignatures: [], runnerFailureRules: [] }
  }
}

async function agent(ctx: Context): Promise<Agent> {
  const scope = ctx.plugin(() => {})
  const id = brandString<SessionId>('pty-loader-agent')
  const session = Session.create(id)
  const value: Agent = {
    id, options: {}, session, model: unsupportedModel(),
    inbox: unsupportedInbox(),
    status: 'idle',
    ctx: scope.ctx,
    send: () => {},
    followup: () => {}, steer: () => {}, inject: () => {}, cancel() {},
    runMaintenance: job => job(new AbortController().signal),
    whenIdle: () => Promise.resolve(),
  }
  await ctx.agents.register(value)
  return value
}

function resultText(result: { content: { type: string; text?: string }[] }): string {
  return result.content.filter(block => block.type === 'text').map(block => block.text).join('')
}

const suite = process.platform === 'linux' || process.platform === 'darwin' ? describe : describe.skip

suite('terminal real Loader composition through cordis.yml', () => {
  it('boots cordis.yml and preserves shell state across real tool calls', async () => {
    root = await mkdtemp(join(tmpdir(), 'webot-pty-loader-'))
    const configPath = join(root, 'cordis.yml')
    await writeFile(configPath, [
      "- name: '@webot/agent'",
      "- name: '@webot/system-prompt'",
      "- name: '@webot/tools'",
      "- name: '@webot/tool-executor-native'",
      "- name: '@webot/terminal'",
      "- name: '@webot/test-sandbox'",
      "- name: '@webot/session-projection'",
      "- name: '@webot/sandbox-policy'",
      '  config:',
      '    mode: danger-full-access',
      `    workspaceRoot: ${JSON.stringify(root)}`,
      "- name: '@webot/subprocess-local'",
      "- name: '@webot/terminal-bash'",
      '  config:',
      '    pollIntervalMs: 10',
      '    exactProbeAfterMs: 20',
      '    idleSilenceMs: 250',
      '    handoffGraceMs: 250',
      '    timeoutMs: 2000',
      '    disposeGraceMs: 500',
      "- name: '@webot/tool-terminal'",
      '',
    ].join('\n'))

    context = new Context()

    provideWorkingDirectoryFixture(context)
    context.baseUrl = pathToFileURL(root).href + '/'
    await context.plugin(Loader)
    context.loader.builtins.include = Include
    const modules = new Map<string, unknown>([
      ['@webot/agent', AgentRegistry],
      ['@webot/system-prompt', SystemPrompt],
      ['@webot/tools', ToolRuntime],
      ['@webot/tool-executor-native', NativeToolExecutor],
      ['@webot/terminal', TerminalSessionService],
      ['@webot/test-sandbox', PassthroughSandbox],
      ['@webot/session-projection', SessionProjectionRegistry],
      ['@webot/sandbox-policy', SandboxPolicyService],
      ['@webot/subprocess-local', LocalSubprocessRuntime],
      ['@webot/terminal-bash', TerminalLocal],
      ['@webot/tool-terminal', ToolPty],
    ])
    context.loader.internal = {
      version: 'v2',
      async import(specifier: string) {
        if (!modules.has(specifier)) throw new Error(`unexpected Loader import: ${specifier}`)
        return modules.get(specifier)
      },
    } as unknown as NonNullable<typeof context.loader.internal>
    await context.loader.create({ name: 'cordis:include', config: { path: pathToFileURL(configPath).href } })
    await context.loader.await()

    const owner = await agent(context)
    const signal = new AbortController().signal
    const spawn = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('spawn'), name: 'terminal_open', arguments: { type: 'shell', name: 'main', cwd: root }, agent: owner,
    })
    expect(resultText(spawn)).toContain('started terminal session pty-1 (main)')

    await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('state'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'export KEEP=loader; cd /' }, agent: owner,
    })
    const read = await executeToolFixture(context, {
      signal, callId: brandString<ToolCallId>('read'), name: 'terminal_send', arguments: { sessionId: 'pty-1', text: 'printf "cwd=%s keep=%s\\n" "$PWD" "$KEEP"' }, agent: owner,
    })
    expect(resultText(read)).toContain('cwd=/ keep=loader')
    expect(context.terminals.list(owner)).toHaveLength(1)
  }, 15_000)
})
