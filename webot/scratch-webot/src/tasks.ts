import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Agent } from '@webot/agent'
import type { Context } from '@webot/cordis'
import { defineTool } from '@webot/tools'

export const DEFAULT_TASKS_PATH = process.env.WEBOT_TASKS?.trim() || join(homedir(), '.webot', 'tasks.json')

interface StoredTask {
  readonly id: string
  readonly name: string
  readonly goal: string
  readonly steps: readonly string[]
  readonly schedule?: string
  readonly appName?: string
  readonly createdAt: string
  readonly updatedAt: string
}

interface TaskStore {
  readonly version: 1
  readonly tasks: readonly StoredTask[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStoredTask(value: unknown): value is StoredTask {
  return isRecord(value)
    && typeof value.id === 'string'
    && typeof value.name === 'string'
    && typeof value.goal === 'string'
    && Array.isArray(value.steps)
    && value.steps.every(step => typeof step === 'string')
    && (value.schedule === undefined || typeof value.schedule === 'string')
    && (value.appName === undefined || typeof value.appName === 'string')
    && typeof value.createdAt === 'string'
    && typeof value.updatedAt === 'string'
}

async function readStore(storePath: string): Promise<TaskStore> {
  try {
    const raw = await readFile(storePath, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.tasks)
      || !parsed.tasks.every(isStoredTask)) {
      throw new Error(`Invalid task store at ${storePath}`)
    }
    return { version: 1, tasks: parsed.tasks }
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') return { version: 1, tasks: [] }
    throw error
  }
}

async function writeStore(storePath: string, store: TaskStore): Promise<void> {
  await mkdir(dirname(storePath), { recursive: true, mode: 0o700 })
  const temporary = `${storePath}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(temporary, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 })
  await rename(temporary, storePath)
}

const jsonOutput = {
  formatResult: (output: unknown) => JSON.stringify(output, null, 2),
}

function publicTask(task: StoredTask): Record<string, unknown> {
  return {
    id: task.id,
    name: task.name,
    goal: task.goal,
    steps: task.steps,
    ...(task.schedule === undefined ? {} : { schedule: task.schedule }),
    ...(task.appName === undefined ? {} : { appName: task.appName }),
    createdAt: task.createdAt,
    updatedAt: task.updatedAt,
  }
}

/**
 * Register natural-language automation task definition tools (`webot_task_*`).
 * Scoped to the active project's `.webot/tasks.json` when resolved by the caller.
 */
export function registerTaskTools(
  ctx: Context,
  resolveStorePath: (agent?: Agent) => string = () => DEFAULT_TASKS_PATH,
): void {
  ctx.tools.register(defineTool({
    name: 'webot_task_save',
    description: 'Create or update a reusable app automation task definition from a natural-language flow. '
      + 'Use this when the user describes an overall workflow to run later in the target app. '
      + 'Steps are ordered plain-language actions; do not invent steps the user did not describe.',
    parameters: {
      id: { type: 'string', description: 'Existing task id to update. Omit to create a new task.' },
      name: { type: 'string', required: true, description: 'Short task title.' },
      goal: { type: 'string', required: true, description: 'What this task achieves when finished.' },
      steps: {
        type: 'array',
        items: { type: 'string' },
        required: true,
        description: 'Ordered natural-language steps captured from the user.',
      },
      schedule: { type: 'string', description: 'Optional human note for when this task runs (for example: weekdays 09:30).' },
      appName: { type: 'string', description: 'Optional target application display name associated with this task.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const storePath = resolveStorePath(execution.agent)
      const steps = args.steps.map(step => step.trim()).filter(step => step.length > 0)
      if (args.name.trim().length === 0) throw new Error('Task name cannot be empty')
      if (args.goal.trim().length === 0) throw new Error('Task goal cannot be empty')
      if (steps.length === 0) throw new Error('Task must contain at least one non-empty step')
      const store = await readStore(storePath)
      const now = new Date().toISOString()
      const existing = args.id === undefined ? undefined : store.tasks.find(task => task.id === args.id)
      const schedule = args.schedule?.trim()
      const appName = args.appName?.trim()
      const task: StoredTask = {
        id: args.id ?? randomUUID().slice(0, 8),
        name: args.name.trim(),
        goal: args.goal.trim(),
        steps,
        ...(schedule ? { schedule } : {}),
        ...(appName ? { appName } : {}),
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      const tasks = existing === undefined
        ? [...store.tasks, task]
        : store.tasks.map(item => item.id === task.id ? task : item)
      await writeStore(storePath, { version: 1, tasks })
      return { saved: true, task: publicTask(task), storePath }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_task_list',
    description: 'List saved natural-language app automation tasks in the current workspace.',
    parameters: {},
    output: jsonOutput,
    async execute(_args, execution) {
      const storePath = resolveStorePath(execution.agent)
      const store = await readStore(storePath)
      return { storePath, tasks: store.tasks.map(publicTask) }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_task_get',
    description: 'Read one saved natural-language task definition by id.',
    parameters: {
      id: { type: 'string', required: true, description: 'Task id returned by webot_task_save or webot_task_list.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const storePath = resolveStorePath(execution.agent)
      const store = await readStore(storePath)
      const task = store.tasks.find(item => item.id === args.id)
      if (task === undefined) throw new Error(`Unknown Webot task id: ${args.id}`)
      return { task: publicTask(task), storePath }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_task_delete',
    description: 'Delete one saved natural-language task definition by id.',
    parameters: {
      id: { type: 'string', required: true, description: 'Task id to remove.' },
    },
    output: jsonOutput,
    async execute(args, execution) {
      const storePath = resolveStorePath(execution.agent)
      const store = await readStore(storePath)
      const task = store.tasks.find(item => item.id === args.id)
      if (task === undefined) throw new Error(`Unknown Webot task id: ${args.id}`)
      await writeStore(storePath, { version: 1, tasks: store.tasks.filter(item => item.id !== args.id) })
      return { deleted: true, task: publicTask(task), storePath }
    },
  }))
}
