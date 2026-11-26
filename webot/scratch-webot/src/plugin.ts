import { AsyncLocalStorage } from 'node:async_hooks'
import { execFile } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import type { Context } from '@webot/cordis'
import type { Agent } from '@webot/agent'
import type {} from '@webot/cua'
import { brandString } from '@webot/brand'
import type { ToolCallId } from '@webot/llm'
import { defineTool } from '@webot/tools'
import { UserQuestionError } from '@webot/user-questions'
import { registerTaskTools } from './tasks.ts'

const execFileAsync = promisify(execFile)
const OCR_PATH = process.env.WEBOT_OCR ?? '/Users/lscho/www/webot/bin/webot-ocr'
const WECHAT_BUNDLE_ID = 'com.tencent.xinWeChat'

export const name = 'webot-wechat'
export const inject = ['tools', 'agents']

interface CuaOutcome {
  readonly value?: unknown
  readonly content?: unknown
  readonly isError?: boolean
}

interface AppInfo {
  readonly appHandle: string
  readonly name: string
  readonly bundleId?: string
  readonly running: boolean
}

interface WindowInfo {
  readonly windowId: string
  readonly appName: string
  readonly title: string
  readonly bounds: { x: number; y: number; width: number; height: number }
  readonly isOnScreen: boolean
  readonly onCurrentSpace: boolean | null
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

interface ScreenshotValue {
  readonly data?: string
  readonly mimeType?: string
  readonly pixelWidth: number
  readonly pixelHeight: number
  readonly attachment?: { readonly path?: string }
}

interface CapturedScreen {
  readonly screenshot: ScreenshotValue
  readonly ocr: OcrResult
}

/**
 * Whether the current async call chain was started by a Webot tool. Raw model calls to `cua` never
 * carry this flag, so the guard below can reject direct input while Webot's own observation and
 * confirmed send paths still use the same CUA tool.
 */
const internalCua = new AsyncLocalStorage<true>()

/** CUA methods that only observe or restore a window and cannot send a message. */
const CUA_OBSERVATION_METHODS = new Set([
  'findApps', 'getActionSchema', 'getApp', 'getCapabilities', 'getState', 'listActions', 'listApps',
  'listWindows', 'screenshot', 'show',
])

/** Dispatch one operation through the registered `cua` tool under the calling Agent. */
async function callCua(
  ctx: Context, agent: Agent, signal: AbortSignal, method: string, params: Record<string, unknown> = {},
): Promise<unknown> {
  const batch = await internalCua.run(true, () => ctx.agents.withInitiator(agent, () => ctx.tools.execute({
    calls: [{
      type: 'tool-call',
      id: brandString<ToolCallId>(`webot-cua-${randomUUID()}`),
      name: 'cua',
      arguments: JSON.stringify({ method, params }),
    }],
    agent,
    signal,
  })))
  const result = batch.results[0]?.result as CuaOutcome | undefined
  if (result === undefined) throw new Error('cua returned no result')
  if (result.isError === true) throw new Error(`cua failed: ${JSON.stringify(result.content ?? result)}`)
  return result.value
}

async function selectWeChat(ctx: Context, agent: Agent, signal: AbortSignal): Promise<AppInfo> {
  const apps = await callCua(ctx, agent, signal, 'listApps') as Array<Record<string, unknown>>
  const running = apps.find(app => String(app.bundleId ?? '') === WECHAT_BUNDLE_ID)
    ?? apps.find(app => /wechat|微信/i.test(String(app.name ?? app.displayName ?? '')))
  if (running !== undefined) {
    const selector = String(running.pid ?? running.id ?? running.bundleId ?? running.name)
    return await callCua(ctx, agent, signal, 'getApp', { selector }) as AppInfo
  }
  const installed = await callCua(ctx, agent, signal, 'findApps', { query: 'WeChat' }) as Array<Record<string, unknown>>
  const match = installed.find(app => /wechat|微信/i.test(String(app.displayName ?? app.name ?? '')))
    ?? installed[0]
  if (match === undefined) throw new Error('WeChat is not installed or its bundle id is not visible to Computer Use')
  return await callCua(ctx, agent, signal, 'getApp', {
    selector: String(match.id ?? match.bundleId ?? match.path),
  }) as AppInfo
}

function pickWindow(windows: readonly WindowInfo[], preferred?: string): WindowInfo {
  if (preferred !== undefined) {
    const exact = windows.find(window => window.windowId === preferred)
    if (exact !== undefined) return exact
  }
  const candidates = windows
    .filter(window => window.isOnScreen && window.bounds.width >= 240 && window.bounds.height >= 200)
    .sort((left, right) => right.bounds.width * right.bounds.height - left.bounds.width * left.bounds.height)
  const window = candidates[0]
  if (window === undefined) throw new Error('WeChat has no usable on-screen window; open its main window first')
  return window
}

async function selectWindow(
  ctx: Context, agent: Agent, signal: AbortSignal, appHandle: string, preferred?: string,
): Promise<WindowInfo> {
  const windows = await callCua(ctx, agent, signal, 'listWindows', { appHandle }) as WindowInfo[]
  return pickWindow(windows, preferred)
}

async function capture(
  ctx: Context, agent: Agent, signal: AbortSignal, appHandle: string, windowId: string,
): Promise<CapturedScreen> {
  const screenshot = await callCua(ctx, agent, signal, 'screenshot', { appHandle, windowId }) as ScreenshotValue
  let file: string
  let temporary = false
  if (typeof screenshot.data === 'string' && screenshot.data.length > 0) {
    file = join(tmpdir(), `webot-${randomUUID()}.png`)
    await writeFile(file, Buffer.from(screenshot.data, 'base64'))
    temporary = true
  } else if (typeof screenshot.attachment?.path === 'string') {
    file = screenshot.attachment.path
  } else {
    throw new Error('cua screenshot returned neither image data nor an attachment path')
  }
  try {
    const { stdout } = await execFileAsync(OCR_PATH, [file], { maxBuffer: 32 * 1024 * 1024 })
    return { screenshot, ocr: JSON.parse(stdout) as OcrResult }
  } finally {
    if (temporary) await unlink(file).catch(() => undefined)
  }
}

function normalize(value: string): string {
  return value.replace(/\s+/g, ' ').trim().toLocaleLowerCase()
}

function findMatches(lines: readonly OcrLine[], query: string, exact: boolean): OcrLine[] {
  const needle = normalize(query)
  if (needle.length === 0) throw new Error('query must not be empty')
  return lines.filter((line) => {
    const text = normalize(line.text)
    return exact ? text === needle : text.includes(needle)
  })
}

function isSendControl(text: string): boolean {
  return /^(?:发送|send)(?:\s*[（(]?\s*s\s*[）)]?)?$/i.test(text.trim())
}

function lineCenter(line: OcrLine): { x: number; y: number } {
  return {
    x: Math.round(line.x + line.width / 2),
    y: Math.round(line.y + line.height / 2),
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function cuaMethodOf(argumentsValue: unknown): string | undefined {
  if (!isRecord(argumentsValue)) return undefined
  return typeof argumentsValue.method === 'string' ? argumentsValue.method : undefined
}

interface SendApproval {
  readonly approved: boolean
  readonly reason?: 'declined' | 'cancelled'
}

/** Ask the human to approve the exact text and chat before any send input is dispatched. */
async function askSendApproval(
  ctx: Context, agent: Agent, signal: AbortSignal, windowTitle: string, text: string,
): Promise<SendApproval> {
  const questions = ctx.get('userQuestions')
  if (questions === undefined) {
    throw new Error('No human answerer is available, so this message cannot be confirmed. Nothing was sent.')
  }
  const approve = 'Send message'
  const reject = 'Cancel'
  try {
    const result = await questions.ask({
      agent,
      signal,
      questions: [{
        id: 'webot-send-approval',
        question: 'Send this exact message in WeChat?',
        detail: `Chat: ${windowTitle}\n\n${text}`,
        options: [{ label: approve }, { label: reject }],
        intent: { kind: 'approval', approve, reject, subject: { name: 'WeChat' } },
      }],
    })
    const answer = result.answers.find(item => item.id === 'webot-send-approval')
    const approved = answer !== undefined
      && (answer.custom === undefined || answer.custom.trim().length === 0)
      && answer.selected.length === 1
      && answer.selected[0] === approve
    return approved ? { approved } : { approved, reason: 'declined' }
  } catch (error) {
    if (error instanceof UserQuestionError && error.code === 'ASK_CANCELLED') {
      return { approved: false, reason: 'cancelled' }
    }
    throw error
  }
}

interface InputPoint {
  readonly x: number
  readonly y: number
}

function inputPoint(captured: CapturedScreen, x?: number, y?: number): InputPoint {
  return {
    x: Math.round(x ?? captured.ocr.imageWidth * 0.55),
    y: Math.round(y ?? captured.ocr.imageHeight * 0.88),
  }
}

async function typeIntoInput(
  ctx: Context, agent: Agent, signal: AbortSignal, app: AppInfo, window: WindowInfo,
  point: InputPoint, text: string,
): Promise<{ focus: unknown; pasted: unknown }> {
  const focus = await callCua(ctx, agent, signal, 'click', {
    appHandle: app.appHandle, windowId: window.windowId, x: point.x, y: point.y,
  })
  await new Promise(resolve => setTimeout(resolve, 120))
  const pasted = await callCua(ctx, agent, signal, 'paste', {
    appHandle: app.appHandle, windowId: window.windowId, text,
  })
  return { focus, pasted }
}

const wechatParameters = {
  windowId: { type: 'string', description: 'Optional WeChat window id returned by wechat_windows.' },
} as const

const jsonOutput = {
  schema: { type: 'object' as const, additionalProperties: true },
  render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
}

export function apply(ctx: Context): void {
  ctx.tools.guard((exec) => {
    if (exec.name === 'cua_run_code') {
      return {
        reason: 'Direct programmatic computer control is disabled in Webot sessions. Use the wechat_* tools.',
        info: { name: 'WebotPolicyError', code: 'WEBOT_RAW_CUA_DENIED' },
      }
    }
    if (exec.name !== 'cua') return
    if (internalCua.getStore() === true) return
    const method = cuaMethodOf(exec.arguments)
    if (method !== undefined && CUA_OBSERVATION_METHODS.has(method)) return
    return {
      reason: 'Direct CUA input is disabled in Webot sessions to enforce message-send confirmation. '
        + 'Use wechat_read / wechat_click_text / wechat_type / wechat_send, which enforce the policy.',
      info: { name: 'WebotPolicyError', code: 'WEBOT_RAW_CUA_DENIED' },
    }
  })

  ctx.tools.register(defineTool({
    name: 'wechat_windows',
    description: 'Select the running WeChat application and list its windows. Call this first in a WeChat task.',
    parameters: {},
    output: jsonOutput,
    async execute(_args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      const app = await selectWeChat(ctx, agent, signal)
      const windows = await callCua(ctx, agent, signal, 'listWindows', { appHandle: app.appHandle }) as WindowInfo[]
      let selected: WindowInfo | null = null
      try {
        selected = pickWindow(windows)
      } catch {
        // Listing windows succeeds even when WeChat has no usable main window.
      }
      return { app, windows, selected }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'wechat_read',
    description: 'Capture the WeChat window, read it with local OCR, and return text lines with pixel coordinates. '
      + 'Optionally scrolls up through earlier messages. Read before acting; never guess chat state.',
    parameters: {
      ...wechatParameters,
      scrollPages: { type: 'number', description: 'Additional earlier screens to read, from 0 to 10. Defaults to 0.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      const app = await selectWeChat(ctx, agent, signal)
      const window = await selectWindow(ctx, agent, signal, app.appHandle, args.windowId)
      const requested = Math.max(0, Math.min(10, Math.floor(args.scrollPages ?? 0)))
      const pages: Array<{ imageWidth: number; imageHeight: number; text: string; lines: readonly OcrLine[] }> = []
      let first: CapturedScreen | undefined
      for (let page = 0; page <= requested; page += 1) {
        if (page > 0) {
          const size = first!.screenshot
          await callCua(ctx, agent, signal, 'scroll', {
            appHandle: app.appHandle,
            windowId: window.windowId,
            x: Math.round(size.pixelWidth / 2),
            y: Math.round(size.pixelHeight / 2),
            deltaLinesY: 8,
          })
          await new Promise(resolve => setTimeout(resolve, 450))
        }
        const captured = await capture(ctx, agent, signal, app.appHandle, window.windowId)
        first ??= captured
        pages.push({
          imageWidth: captured.ocr.imageWidth,
          imageHeight: captured.ocr.imageHeight,
          text: captured.ocr.text,
          lines: captured.ocr.lines,
        })
      }
      return {
        app: { appHandle: app.appHandle, name: app.name, bundleId: app.bundleId },
        window,
        pixelSize: { width: first!.screenshot.pixelWidth, height: first!.screenshot.pixelHeight },
        pages,
        ...requested > 0 ? { note: 'Pages are newest first; consecutive pages may overlap.' } : {},
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'wechat_click_text',
    description: 'Find text in a fresh OCR read of the WeChat window and click its center. '
      + 'Use exact text from wechat_read; when several lines match, inspect the returned candidates and retry with index.',
    parameters: {
      ...wechatParameters,
      query: { type: 'string', required: true, description: 'Text to find in the current WeChat window.' },
      exact: { type: 'boolean', description: 'Require the whole OCR line to match. Defaults to true.' },
      index: { type: 'number', description: 'Zero-based match index when several lines match.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      const app = await selectWeChat(ctx, agent, signal)
      const window = await selectWindow(ctx, agent, signal, app.appHandle, args.windowId)
      const captured = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const matches = findMatches(captured.ocr.lines, args.query, args.exact !== false)
      if (matches.length === 0) {
        return { clicked: false, reason: 'no match', query: args.query, lines: captured.ocr.lines }
      }
      const index = args.index ?? 0
      if (matches.length > 1 && args.index === undefined) {
        return { clicked: false, reason: 'ambiguous; pass index', matches: matches.map(line => ({ ...line, center: lineCenter(line) })) }
      }
      const target = matches[index]
      if (target === undefined) throw new Error(`match index ${index} is out of range (${matches.length} matches)`)
      if (isSendControl(target.text)) {
        return {
          clicked: false,
          reason: 'Send controls cannot be clicked directly. Use wechat_send so the user can approve the exact message.',
          matched: target,
        }
      }
      const center = lineCenter(target)
      const action = await callCua(ctx, agent, signal, 'click', {
        appHandle: app.appHandle,
        windowId: window.windowId,
        x: center.x,
        y: center.y,
      })
      return { clicked: true, matched: target, center, action, matchCount: matches.length }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'wechat_type',
    description: 'Click the WeChat message input area and paste literal text without sending it. '
      + 'Use this to prepare a draft for the user to review; send only through wechat_send.',
    parameters: {
      ...wechatParameters,
      text: { type: 'string', required: true, description: 'Literal text to place in the input box.' },
      inputX: { type: 'number', description: 'Optional input-box click X in screenshot pixels.' },
      inputY: { type: 'number', description: 'Optional input-box click Y in screenshot pixels.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      const app = await selectWeChat(ctx, agent, signal)
      const window = await selectWindow(ctx, agent, signal, app.appHandle, args.windowId)
      const captured = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const point = inputPoint(captured, args.inputX, args.inputY)
      const typed = await typeIntoInput(ctx, agent, signal, app, window, point, args.text)
      return { sent: false, inputPoint: point, ...typed }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'wechat_send',
    description: 'Send one WeChat message after explicit per-message human approval. '
      + 'Before calling, read the window to confirm the intended chat; the approval card shows the chat title and exact text. '
      + 'Nothing is sent when the user declines or dismisses the card.',
    parameters: {
      ...wechatParameters,
      text: { type: 'string', required: true, description: 'Literal message text to send.' },
      inputX: { type: 'number', description: 'Optional input-box click X in screenshot pixels.' },
      inputY: { type: 'number', description: 'Optional input-box click Y in screenshot pixels.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      if (typeof args.text !== 'string' || args.text.length === 0) throw new Error('text must not be empty')
      const app = await selectWeChat(ctx, agent, signal)
      const window = await selectWindow(ctx, agent, signal, app.appHandle, args.windowId)
      const before = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const approval = await askSendApproval(ctx, agent, signal, window.title, args.text)
      if (!approval.approved) {
        return { sent: false, reason: approval.reason ?? 'declined', text: args.text }
      }
      // Approval can take a while; use a fresh capture for the click point and verify the draft before Return.
      const ready = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const point = inputPoint(ready, args.inputX, args.inputY)
      await typeIntoInput(ctx, agent, signal, app, window, point, args.text)
      const draft = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const draftProbe = normalize(args.text).slice(0, 16)
      if (draftProbe.length > 0 && !normalize(draft.ocr.text).includes(draftProbe)) {
        return {
          sent: false,
          reason: 'draft not verified in the input area; nothing was sent',
          inputPoint: point,
          note: 'Inspect the WeChat input box before retrying. The text was pasted but Return was not pressed.',
        }
      }
      const enter = await callCua(ctx, agent, signal, 'pressKey', {
        appHandle: app.appHandle, windowId: window.windowId, key: 'Return',
      })
      await new Promise(resolve => setTimeout(resolve, 700))
      const after = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const probe = normalize(args.text).slice(0, 24)
      const visible = probe.length > 0 && normalize(after.ocr.text).includes(probe)
      return {
        sent: true,
        inputPoint: point,
        enter,
        verified: visible,
        note: visible
          ? 'The text is visible in the window after dispatch.'
          : 'Input was dispatched but the sent text was not found in the next OCR read; inspect the window before retrying.',
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'wechat_scroll',
    description: 'Scroll inside the WeChat message area. Positive deltaLinesY reveals earlier messages; negative reveals later ones.',
    parameters: {
      ...wechatParameters,
      deltaLinesY: { type: 'number', required: true, description: 'Lines to scroll, from -10 to 10.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const agent = execution.agent!
      const signal = execution.signal
      const app = await selectWeChat(ctx, agent, signal)
      const window = await selectWindow(ctx, agent, signal, app.appHandle, args.windowId)
      const captured = await capture(ctx, agent, signal, app.appHandle, window.windowId)
      const action = await callCua(ctx, agent, signal, 'scroll', {
        appHandle: app.appHandle,
        windowId: window.windowId,
        x: Math.round(captured.ocr.imageWidth / 2),
        y: Math.round(captured.ocr.imageHeight / 2),
        deltaLinesY: Math.max(-10, Math.min(10, Math.round(args.deltaLinesY))),
      })
      return { action }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'wechat_status',
    description: 'Report the Webot plugin environment, visible tools, and Computer Use permissions.',
    parameters: {},
    output: jsonOutput,
    async execute(_args, execution) {
      const tools = ctx.tools.definitions(execution.agent).map(definition => definition.name).sort()
      let cua: unknown
      try {
        cua = await callCua(ctx, execution.agent!, execution.signal, 'getCapabilities')
      } catch (error) {
        cua = { error: error instanceof Error ? error.message : String(error) }
      }
      return { pid: process.pid, cwd: process.cwd(), tools, cua }
    },
  }))

  registerTaskTools(ctx)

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
    description: 'Run local Vision OCR on an image file and return its text lines with pixel coordinates.',
    parameters: {
      path: { type: 'string', required: true, description: 'Absolute path to a PNG or JPEG screenshot.' },
    },
    output: jsonOutput,
    async execute(args) {
      const { stdout } = await execFileAsync(OCR_PATH, [args.path], { maxBuffer: 32 * 1024 * 1024 })
      return JSON.parse(stdout) as unknown
    },
  }))
}
