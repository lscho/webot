import { execFile } from 'node:child_process'
import { existsSync } from 'node:fs'
import { readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Agent } from '@webot/agent'
import type { Context } from '@webot/cordis'
import type {} from '@webot/cua'
import { defineTool } from '@webot/tools'
import { UserQuestionError } from '@webot/user-questions'
import type {} from '@webot/working-directory'
import type {} from '@webot/workspace'
import type { WorkspaceTargetApp } from '@webot/workspace/types'
import { DEFAULT_TASKS_PATH, registerTaskTools } from './tasks.ts'

const execFileAsync = promisify(execFile)
const OCR_PATH = process.env.WEBOT_OCR ?? '/Users/lscho/www/webot/bin/webot-ocr'

export const name = 'webot-app-control'
export const inject = ['tools', 'agents', 'systemPrompt']

interface AgentWorkspaceBinding {
  readonly cwd?: string | undefined
  readonly workspaceTitle?: string | undefined
  readonly isRegisteredWorkspace: boolean
  readonly targetApp?: WorkspaceTargetApp | undefined
}

interface OcrLine {
  readonly text: string
  readonly confidence: number
  readonly x: number
  readonly y: number
  readonly width: number
  readonly height: number
}

interface OcrResult {
  readonly imageWidth: number
  readonly imageHeight: number
  readonly text: string
  readonly lines: readonly OcrLine[]
}

const jsonOutput = {
  formatResult: (output: unknown) => JSON.stringify(output, null, 2),
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function normalizeTargetApp(value: unknown): WorkspaceTargetApp | undefined {
  if (!isRecord(value)) return undefined
  const id = nonEmptyString(value.id)
  const appName = nonEmptyString(value.name)
  if (!id || !appName) return undefined
  const bundleId = nonEmptyString(value.bundleId)
  const path = nonEmptyString(value.path)
  const executablePath = nonEmptyString(value.executablePath)
  return {
    id,
    name: appName,
    ...(bundleId ? { bundleId } : {}),
    ...(path ? { path } : {}),
    ...(executablePath ? { executablePath } : {}),
  }
}

async function readAppMetadataFile(cwd: string): Promise<WorkspaceTargetApp | undefined> {
  try {
    const raw = await readFile(join(cwd, '.webot', 'app.json'), 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed)) return undefined
    return normalizeTargetApp(parsed.targetApp)
  } catch {
    return undefined
  }
}

function parseOcrOutput(stdout: string): OcrResult {
  const parsed: unknown = JSON.parse(stdout)
  if (!isRecord(parsed) || typeof parsed.imageWidth !== 'number' || typeof parsed.imageHeight !== 'number'
    || typeof parsed.text !== 'string' || !Array.isArray(parsed.lines)) {
    throw new Error('webot-ocr returned an unexpected JSON shape')
  }
  const lines: OcrLine[] = []
  for (const line of parsed.lines) {
    if (!isRecord(line) || typeof line.text !== 'string' || typeof line.confidence !== 'number'
      || typeof line.x !== 'number' || typeof line.y !== 'number'
      || typeof line.width !== 'number' || typeof line.height !== 'number') {
      continue
    }
    lines.push({
      text: line.text,
      confidence: line.confidence,
      x: line.x,
      y: line.y,
      width: line.width,
      height: line.height,
    })
  }
  return {
    imageWidth: parsed.imageWidth,
    imageHeight: parsed.imageHeight,
    text: parsed.text,
    lines,
  }
}

function normalizePathSelector(value: string): string {
  return value.trim().replace(/\/+$/, '')
}

function matchesTargetAppSelector(selector: string, targetApp: WorkspaceTargetApp): boolean {
  const trimmed = selector.trim()
  if (!trimmed) return false
  if (trimmed === targetApp.id) return true
  if (targetApp.bundleId && trimmed.toLowerCase() === targetApp.bundleId.toLowerCase()) return true
  if (trimmed.toLowerCase() === targetApp.name.toLowerCase()) return true
  if (targetApp.path && normalizePathSelector(trimmed) === normalizePathSelector(targetApp.path)) return true
  return false
}

function buildTargetAppPrompt(targetApp: WorkspaceTargetApp): string {
  const selector = targetApp.bundleId ?? targetApp.path ?? targetApp.id
  return [
    '## Target Application Project Scope',
    `- Bound application: **${targetApp.name}**`,
    ...(targetApp.bundleId ? [`- Bundle ID: \`${targetApp.bundleId}\``] : []),
    ...(targetApp.path ? [`- Application path: \`${targetApp.path}\``] : []),
    `- Always obtain the application handle via \`cua.getApp(${JSON.stringify(selector)})\` (never use numeric PID strings or access other applications in this project).`,
    '- Inspect the Accessibility (AX) tree first via `getAccessibilityTree`; fall back to screenshots plus `webot_ocr_file` when visual layout or custom-rendered controls are unclear.',
    '- Before performing irreversible or high-impact external actions (such as sending messages/emails, submitting orders/forms, deleting records, or publishing content), ALWAYS call `webot_confirm_action` first and proceed only when `approved === true`.',
    '- Persist reusable user-described workflows in `.webot/tasks.json` via `webot_task_save`.',
  ].join('\n')
}

function buildGeneralControlPrompt(): string {
  return [
    '## Webot Desktop Control Guidelines',
    '- No single target application is bound to this folder workspace.',
    '- Prefer Accessibility (AX) tree inspection via `cua` / `cua_run_code`, falling back to screenshots plus `webot_ocr_file` when needed.',
    '- Always ask explicit human approval via `webot_confirm_action` before sending messages/emails, deleting data, or submitting irreversible external actions.',
  ].join('\n')
}

function resolveCwd(ctx: Context, agent?: Agent): string | undefined {
  if (!agent) return undefined
  const workingDirectory = ctx.get('workingDirectory')
  if (workingDirectory !== undefined) {
    return workingDirectory.get(agent.session)
  }
  return agent.session.header.cwd ?? undefined
}

export function apply(ctx: Context): void {
  const bindings = new WeakMap<Agent, AgentWorkspaceBinding>()
  const boundAgents = new WeakSet<Agent>()
  const cleanups: Array<() => void> = []
  ctx.effect(() => () => {
    for (const dispose of cleanups.splice(0)) dispose()
  }, 'webot-app-control.agent-bindings')

  const resolveBinding = async (agent: Agent): Promise<AgentWorkspaceBinding> => {
    const cached = bindings.get(agent)
    if (cached) return cached
    const cwd = resolveCwd(ctx, agent)
    const registry = ctx.get('workspaceRegistry')
    const workspace = cwd && registry ? await registry.resolveByPath(cwd) : undefined
    const targetApp = workspace?.targetApp ?? (cwd ? await readAppMetadataFile(cwd) : undefined)
    const binding: AgentWorkspaceBinding = {
      cwd,
      workspaceTitle: workspace?.title,
      isRegisteredWorkspace: workspace !== undefined,
      targetApp,
    }
    bindings.set(agent, binding)
    return binding
  }

  const resolveTasksPath = (agent?: Agent): string => {
    if (!agent) return DEFAULT_TASKS_PATH
    const binding = bindings.get(agent)
    const cwd = binding?.cwd ?? resolveCwd(ctx, agent)
    if (cwd && (binding?.targetApp !== undefined || binding?.isRegisteredWorkspace || existsSync(join(cwd, '.webot')))) {
      return join(cwd, '.webot', 'tasks.json')
    }
    return DEFAULT_TASKS_PATH
  }

  const bindAgent = async (agent: Agent): Promise<void> => {
    if (boundAgents.has(agent)) return
    boundAgents.add(agent)
    const binding = await resolveBinding(agent)
    const targetApp = binding.targetApp
    const order = ctx.systemPrompt.getSectionOrder('TOOL_COMPUTER_USE') + 1

    cleanups.push(agent.ctx.systemPrompt.section({
      name: 'webot-target-app',
      order,
      text: targetApp ? buildTargetAppPrompt(targetApp) : buildGeneralControlPrompt(),
      retirement: 'Webot target-application project instructions no longer apply.',
    }))

    if (targetApp !== undefined) {
      cleanups.push(agent.ctx.tools.guard((exec) => {
        if (exec.name !== 'cua') return
        if (!isRecord(exec.arguments)) return
        if (exec.arguments.method !== 'getApp') return
        const params = isRecord(exec.arguments.params) ? exec.arguments.params : undefined
        const selector = params?.selector
        if (typeof selector === 'string' && matchesTargetAppSelector(selector, targetApp)) {
          return
        }
        const preferred = targetApp.bundleId ?? targetApp.path ?? targetApp.id
        return {
          reason: `This project is scoped to "${targetApp.name}" (${preferred}). `
            + `Pass ${JSON.stringify(preferred)} to cua.getApp(...) instead of ${JSON.stringify(selector)}.`,
          info: { name: 'WebotPolicyError', code: 'WEBOT_PROJECT_APP_MISMATCH' },
        }
      }))
    }
  }

  for (const agent of ctx.agents.list()) {
    void bindAgent(agent).catch((error: unknown) => {
      ctx.logger.warn(`Failed to bind Webot target app policy: ${String(error)}`)
    })
  }

  ctx.on('agent/created', async ({ agent }) => {
    await bindAgent(agent)
  })

  registerTaskTools(ctx, resolveTasksPath)

  ctx.tools.register(defineTool({
    name: 'webot_confirm_action',
    description: 'Ask the human user for explicit approval before performing an irreversible or high-impact external action '
      + '(such as sending messages/emails, submitting orders/forms, deleting records, or publishing content). '
      + 'Proceed only if the result returns { approved: true }.',
    parameters: {
      appName: { type: 'string', description: 'Application display name. Defaults to the project target app.' },
      action: { type: 'string', required: true, description: 'Short action summary, e.g. "Send message" or "Delete draft".' },
      target: { type: 'string', description: 'Recipient, window title, URL, or resource identifier affected.' },
      details: { type: 'string', required: true, description: 'Exact payload or parameters to display for user confirmation.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      const questions = ctx.get('userQuestions')
      if (questions === undefined) {
        throw new Error('No human answerer is available, so this action cannot be confirmed.')
      }
      const binding = await resolveBinding(agent)
      const subjectName = args.appName?.trim() || binding.targetApp?.name || 'Desktop App'
      const approve = 'Approve'
      const reject = 'Cancel'
      const detail = args.target?.trim()
        ? `Target: ${args.target.trim()}\n\n${args.details}`
        : args.details
      try {
        const result = await questions.ask({
          agent,
          signal,
          questions: [{
            id: 'webot-action-approval',
            question: `Allow "${args.action}" in ${subjectName}?`,
            detail,
            options: [{ label: approve }, { label: reject }],
            intent: { kind: 'approval', approve, reject, subject: { name: subjectName } },
          }],
        })
        const answer = result.answers.find(item => item.id === 'webot-action-approval')
        const approved = answer !== undefined
          && (answer.custom === undefined || answer.custom.trim().length === 0)
          && answer.selected.length === 1
          && answer.selected[0] === approve
        return approved ? { approved: true, subjectName } : { approved: false, reason: 'declined', subjectName }
      } catch (error) {
        if (error instanceof UserQuestionError && error.code === 'ASK_CANCELLED') {
          return { approved: false, reason: 'cancelled', subjectName }
        }
        throw error
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_permissions',
    description: 'Report the macOS Accessibility and Screen Recording permission state of the Computer Use helper. '
      + 'Use action=request to ask macOS for one permission, or action=open to open the matching System Settings pane. '
      + 'The user must still approve the request in System Settings; this tool cannot grant access.',
    parameters: {
      action: { type: 'string', description: 'One of status (default), request, or open.' },
      permission: { type: 'string', description: 'For request/open: accessibility or screenRecording.' },
    },
    output: jsonOutput,
    async execute(args) {
      const access = ctx.get('cuaAccess')
      if (access === undefined) throw new Error('Computer Use access service is not mounted in this profile')
      const action = args.action ?? 'status'
      if (action === 'status') return { action, state: await access.systemStatus() }
      const permission = args.permission
      if (permission !== 'accessibility' && permission !== 'screenRecording') {
        throw new Error('permission must be accessibility or screenRecording for request/open')
      }
      if (action === 'request') {
        const state = await access.requestPermission(permission, 'zh')
        return { action, permission, state, note: 'Approve the system prompt and enable the helper in System Settings.' }
      }
      if (action === 'open') {
        await access.openSettings(permission, 'zh')
        return { action, permission, opened: true }
      }
      throw new Error('action must be status, request, or open')
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_ocr_file',
    description: 'Run local Apple Vision OCR on an image file and return recognized text lines with pixel coordinates.',
    parameters: {
      path: { type: 'string', required: true, description: 'Absolute path to a PNG or JPEG screenshot.' },
    },
    output: jsonOutput,
    async execute(args) {
      const { stdout } = await execFileAsync(OCR_PATH, [args.path], { maxBuffer: 32 * 1024 * 1024 })
      return parseOcrOutput(stdout)
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_status',
    description: 'Report runtime workspace binding, target application scope, tasks store path, CUA permission status, and available tools.',
    parameters: {},
    output: jsonOutput,
    async execute(_args, execution) {
      const agent = execution.agent
      const binding = agent ? await resolveBinding(agent) : { isRegisteredWorkspace: false }
      const tasksPath = resolveTasksPath(agent)
      const access = ctx.get('cuaAccess')
      let permissions: unknown = 'unavailable'
      if (access !== undefined) {
        try {
          permissions = await access.systemStatus()
        } catch (error) {
          permissions = { error: error instanceof Error ? error.message : String(error) }
        }
      }
      const tools = agent ? ctx.tools.definitions(agent).map(tool => tool.name) : []
      return {
        pid: process.pid,
        cwd: binding.cwd ?? process.cwd(),
        workspaceTitle: binding.workspaceTitle,
        targetApp: binding.targetApp ?? null,
        tasksPath,
        permissions,
        tools,
      }
    },
  }))
}
