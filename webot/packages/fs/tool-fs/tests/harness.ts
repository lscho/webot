import { Context } from '@webot/cordis'
import WorkingDirectory from '@webot/working-directory'
import type { Agent } from '@webot/agent'
import AgentLoop from '@webot/agent-loop'
import { mountAgentLoopTestDependencies } from '@webot/agent-loop-testkit'
import LocalFileSystem from '@webot/fs-local'
import * as FsPolicy from '@webot/fs-observation-policy'
import * as ToolFs from '@webot/tool-fs'
import * as LlmDeepSeek from '@webot/llm-deepseek-api-key'
import DeepSeekAuth from '@webot/deepseek-auth'

/**
 * Build the real fs-tool stack for with-key e2e tests. Agents have no session
 * cwd, so `fsCwd` is their workspace; `persona` configures the deployment prompt.
 * This helper lives outside the e2e glob so imports do not register tests.
 */
export async function fsHarness(fsCwd: string, persona = ''): Promise<Context> {
  const ctx = new Context()
  await mountAgentLoopTestDependencies(ctx, { systemPrompt: { personaPrefix: persona } })
  await ctx.plugin(AgentLoop, { agents: [] })
  await ctx.plugin(DeepSeekAuth)
  await ctx.plugin(LlmDeepSeek)
  await ctx.plugin(LocalFileSystem, { cwd: fsCwd })
  await ctx.plugin(WorkingDirectory, { defaultDirectory: fsCwd })
  await ctx.plugin(FsPolicy)
  await ctx.plugin(ToolFs)
  return ctx
}

export function waitForIdle(ctx: Context, agent: Agent): Promise<void> {
  return new Promise((resolve) => {
    const dispose = ctx.on('agent/status', ({ agent: subject, status }) => {
      if (subject === agent && status === 'idle') {
        dispose()
        resolve()
      }
    })
  })
}
