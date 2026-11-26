/** The standalone SDK-minimal bundle's complete declared Cordis tree. */

import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'
import { parseEntryYaml } from '@webot/cordis-plugin-include'

function packageName(specifier: string): string {
  return specifier.startsWith('@') ? specifier.split('/').slice(0, 2).join('/') : specifier.split('/')[0]!
}

describe('webot-sdk-minimal bundle', () => {
  it('declares one standalone allowlisted tree with every row dependency', () => {
    const root = fileURLToPath(new URL('..', import.meta.url))
    const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8')) as {
      dependencies?: Record<string, string>
      webot?: { bundle?: { patch?: string } }
    }
    expect(manifest.webot?.bundle?.patch).toBe('./cordis.patch.yml')
    const patches = parseEntryYaml(readFileSync(resolve(root, manifest.webot!.bundle!.patch!), 'utf8')) as Array<{ insert?: Array<{ id?: string; inject?: string[]; name?: string; config?: Record<string, unknown>; disabled?: unknown }> }>
    expect(patches).toHaveLength(1)
    const rows = patches[0]?.insert ?? []
    expect(rows.map(row => [row.id, row.name])).toEqual([
      ['sdk-app-startup', '@webot/sdk-app'],
      ['sdk-jsonrpc-server', '@webot/sdk-jsonrpc-server'],
      ['deepseek-llm-api-extensions', '@webot/deepseek-llm-api-extensions'],
      ['session-log-deepseek', '@webot/session-log-deepseek'],
      ['plugin-package-inventory-deepseek', '@webot/plugin-package-inventory-deepseek'],
      ['deepseek-auth', '@webot/deepseek-auth'],
      ['llm-deepseek', '@webot/llm-deepseek-api-key'],
      ['sandbox', '@webot/sandbox-local'],
      ['filesystem', '@webot/fs-local'],
      ['attachment-local', '@webot/attachment-local'],
      ['tool-fs', '@webot/tool-fs'],
      ['working-directory', '@webot/working-directory'],
      ['session-projection', '@webot/session-projection'],
      ['token-meter', '@webot/token-meter'],
      ['compaction-basic', '@webot/compaction-basic'],
      ['image-offload', '@webot/compaction-image-offload'],
      ['sandbox-policy', '@webot/sandbox-policy'],
      ['subprocess', '@webot/subprocess-local'],
      ['pty', '@webot/terminal'],
      ['terminal-bash', '@webot/terminal-bash'],
      ['terminal-pwsh', '@webot/terminal-bash'],
      ['timer', '@webot/cordis-plugin-timer'],
      ['llm', '@webot/llm'],
      ['session', '@webot/session'],
      ['session-title', '@webot/session-title'],
      ['system-prompt', '@webot/system-prompt'],
      ['tools', '@webot/tools'],
      ['tool-executor-native', '@webot/tool-executor-native'],
      ['mcp-resources', '@webot/mcp-resources'],
      ['agent', '@webot/agent'],
      ['llm-retry', '@webot/llm-retry'],
      ['jobs', '@webot/jobs-local'],
      ['agent-loop', '@webot/agent-loop'],
      ['persistent-bash', '@webot/tool-bash-persistent'],
      ['persistent-pwsh', '@webot/tool-pwsh-persistent'],
      ['sessions', '@webot/session-persistence-jsonl'],
      ['session-checkpoint-policy', '@webot/session-checkpoint-policy'],
    ])
    expect(rows.find(row => row.id === 'sdk-app-startup')?.config).toEqual({ profile: 'sdk-minimal' })
    expect(rows.find(row => row.id === 'sdk-jsonrpc-server')).toMatchObject({
      inject: ['sdkAppStartup', 'loader'],
      config: { maxTokensAsSuccess: false },
    })
    expect(rows.find(row => row.id === 'llm-deepseek')?.config).toEqual({
      apiKeyEnv: 'DEEPSEEK_API_KEY',
      defaultContextWindow: { __jsExpr: 'Number(process.env.WEBOT_CONTEXT_WINDOW ?? 1000000)' },
      streamIdleTimeoutMs: 172800000,
    })
    expect(rows.find(row => row.id === 'system-prompt')?.config).toEqual({
      includeHarnessIdentity: false,
      includeRuntimeContext: false,
      personaPrefix: { __jsExpr: "process.env.WEBOT_SYSTEM_PROMPT ?? 'You are a helpful software engineer assistant.'" },
    })
    expect(rows.find(row => row.id === 'agent-loop')?.config).toEqual({ agents: [] })
    expect(rows.find(row => row.id === 'tool-fs')?.config).toEqual({ read: false, readImage: true, write: false, edit: false })
    expect(rows.find(row => row.id === 'compaction-basic')?.config).toBeUndefined()
    expect(rows.find(row => row.id === 'terminal-bash')).toMatchObject({
      disabled: { __jsExpr: "process.platform === 'win32'" },
    })
    expect(rows.find(row => row.id === 'terminal-pwsh')).toMatchObject({
      disabled: { __jsExpr: "process.platform !== 'win32'" },
      config: { shellDialect: 'pwsh', timeoutMs: 300000 },
    })
    expect(Object.keys(manifest.dependencies ?? {}).sort()).toEqual(
      [...new Set(rows.map(row => row.name).filter((name): name is string => name !== undefined).map(packageName))].sort(),
    )
  })
})
