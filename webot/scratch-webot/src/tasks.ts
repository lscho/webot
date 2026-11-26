/** Persistent natural-language WeChat task definitions owned by the Webot plugin. */
import { randomUUID } from 'node:crypto'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join } from 'node:path'
import type { Context } from '@webot/cordis'
import { defineTool } from '@webot/tools'

const STORE_PATH = process.env.WEBOT_TASKS ?? join(homedir(), '.webot', 'tasks.json')

interface StoredTask {
  readonly id: string
  readonly name: string
  readonly goal: string
  readonly steps: readonly string[]
  readonly schedule?: string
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
    && typeof value.createdAt === 'string'
    && typeof value.updatedAt === 'string'
}

async function readStore(): Promise<TaskStore> {
  try {
    const raw = await readFile(STORE_PATH, 'utf8')
    const parsed: unknown = JSON.parse(raw)
    if (!isRecord(parsed) || parsed.version !== 1 || !Array.isArray(parsed.tasks)
      || !parsed.tasks.every(isStoredTask)) {
      throw new Error(`Webot task file is not a version 1 task store: ${STORE_PATH}`)
    }
    return { version: 1, tasks: parsed.tasks }
  } catch (error) {
    if (isRecord(error) && error.code === 'ENOENT') return { version: 1, tasks: [] }
    throw error
  }
}

async function writeStore(store: TaskStore): Promise<void> {
  await mkdir(dirname(STORE_PATH), { recursive: true, mode: 0o700 })
  const temporary = `${STORE_PATH}.${process.pid}.${randomUUID()}.tmp`
  await writeFile(temporary, `${JSON.stringify(store, null, 2)}\n`, { mode: 0o600 })
  await rename(temporary, STORE_PATH)
}

function requireText(value: string, field: string): string {
  const text = value.trim()
  if (text.length === 0) throw new Error(`${field} must not be empty`)
  return text
}

function publicTask(task: StoredTask): StoredTask {
  return task
}

const jsonOutput = {
  schema: { type: 'object' as const, additionalProperties: true },
  render: (_args: unknown, value: unknown) => [{ type: 'text' as const, text: JSON.stringify(value, null, 2) }],
}

/**
 * Register task definition tools. The task store holds the user's natural-language flow; execution
 * happens through the WeChat tools and `todo_write` when the user asks to run a task.
 * @param ctx - host context whose tool registry receives the definitions.
 */
export function registerTaskTools(ctx: Context): void {
  ctx.tools.register(defineTool({
    name: 'webot_task_save',
    description: 'Create or update a reusable WeChat task definition from a natural-language flow. '
      + 'Use this when the user describes an overall workflow to perform later. '
      + 'Steps are ordered plain-language actions; do not invent steps the user did not describe.',
    parameters: {
      name: { type: 'string', required: true, description: 'Short task name, such as morning-group-summary.' },
      goal: { type: 'string', required: true, description: 'One-sentence outcome the task should achieve.' },
      steps: {
        type: 'array',
        items: { type: 'string' },
        required: true,
        description: 'Ordered plain-language steps of the flow, one action per item.',
      },
      schedule: { type: 'string', description: 'Optional natural-language recurrence, such as every weekday at 09:00.' },
      id: { type: 'string', description: 'Existing task id to update. Omit to create a new task.' },
    },
    output: jsonOutput,
    async execute(args) {
      const name = requireText(args.name, 'name')
      const goal = requireText(args.goal, 'goal')
      if (args.steps.length === 0) throw new Error('steps must contain at least one step')
      const steps = args.steps.map((step, index) => requireText(step, `steps[${index}]`))
      const store = await readStore()
      const now = new Date().toISOString()
      const existing = args.id === undefined ? undefined : store.tasks.find(task => task.id === args.id)
      if (args.id !== undefined && existing === undefined) throw new Error(`Unknown Webot task id: ${args.id}`)
      const task: StoredTask = {
        id: existing?.id ?? `task-${randomUUID()}`,
        name,
        goal,
        steps,
        ...args.schedule === undefined || args.schedule.trim().length === 0 ? {} : { schedule: args.schedule.trim() },
        createdAt: existing?.createdAt ?? now,
        updatedAt: now,
      }
      const tasks = existing === undefined
        ? [...store.tasks, task]
        : store.tasks.map(item => item.id === task.id ? task : item)
      await writeStore({ version: 1, tasks })
      return { saved: true, task: publicTask(task), storePath: STORE_PATH }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_task_list',
    description: 'List saved Webot task definitions with their ids, goals, and schedules.',
    parameters: {},
    output: jsonOutput,
    async execute() {
      const store = await readStore()
      return {
        storePath: STORE_PATH,
        tasks: store.tasks.map(task => ({
          id: task.id, name: task.name, goal: task.goal, steps: task.steps.length,
          ...task.schedule === undefined ? {} : { schedule: task.schedule },
          updatedAt: task.updatedAt,
        })),
      }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_task_get',
    description: 'Read one saved Webot task definition, including its ordered steps, before executing or editing it.',
    parameters: {
      id: { type: 'string', required: true, description: 'Task id returned by webot_task_save or webot_task_list.' },
    },
    output: jsonOutput,
    async execute(args) {
      const store = await readStore()
      const task = store.tasks.find(item => item.id === args.id)
      if (task === undefined) throw new Error(`Unknown Webot task id: ${args.id}`)
      return { task: publicTask(task), storePath: STORE_PATH }
    },
  }))

  ctx.tools.register(defineTool({
    name: 'webot_task_delete',
    description: 'Delete one saved Webot task definition. The conversation and any completed work are unaffected.',
    parameters: {
      id: { type: 'string', required: true, description: 'Task id to delete.' },
    },
    output: jsonOutput,
    async execute(args) {
      const store = await readStore()
      const task = store.tasks.find(item => item.id === args.id)
      if (task === undefined) throw new Error(`Unknown Webot task id: ${args.id}`)
      await writeStore({ version: 1, tasks: store.tasks.filter(item => item.id !== args.id) })
      return { deleted: true, task: publicTask(task), storePath: STORE_PATH }
    },
  }))
}
