import { access, mkdir, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { WorkspaceRegistry } from '@webot/workspace'
import type { WorkspaceTargetApp } from '@webot/workspace/types'

export interface AppProjectOptions {
  /** Explicit root directory where managed app-control project folders live. */
  readonly projectsDirectory?: string | undefined
  /** Test/environment documents override directory; projects live under `<documentsDirectory>/projects`. */
  readonly documentsDirectory?: string | undefined
}

export interface PreparedAppProject {
  readonly path: string
  readonly title: string
  readonly targetApp: WorkspaceTargetApp
}

/** Resolve the Webot runtime home directory without touching `.dsh` or `.agents`. */
export function resolveWebotHomeDirectory(env: NodeJS.ProcessEnv = process.env): string {
  const configured = env.WEBOT_HOME?.trim()
  if (configured) return path.resolve(configured)
  return path.join(os.homedir(), '.webot')
}

/** Resolve the root folder under which managed app-control project directories are created. */
export function resolveAppProjectsDirectory(options: AppProjectOptions = {}): string {
  if (options.projectsDirectory !== undefined) {
    return path.resolve(options.projectsDirectory)
  }
  if (options.documentsDirectory !== undefined) {
    return path.join(path.resolve(options.documentsDirectory), 'projects')
  }
  return path.join(resolveWebotHomeDirectory(), 'projects')
}

function normalizeTargetApp(targetApp: WorkspaceTargetApp): WorkspaceTargetApp {
  const id = targetApp.id.trim()
  const name = targetApp.name.trim()
  return {
    id: id || targetApp.bundleId?.trim() || targetApp.path?.trim() || name,
    name: name || id,
    ...(targetApp.bundleId?.trim() ? { bundleId: targetApp.bundleId.trim() } : {}),
    ...(targetApp.path?.trim() ? { path: targetApp.path.trim() } : {}),
    ...(targetApp.executablePath?.trim() ? { executablePath: targetApp.executablePath.trim() } : {}),
  }
}

function sanitizeDirectorySlug(rawName: string, fallback: string): string {
  const normalized = rawName.normalize('NFC').trim()
  const cleaned = normalized
    .replace(/[/\\<>:"|?*\x00-\x1f]+/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .replace(/^[.-]+|[.-]+$/g, '')
  if (cleaned.length > 0) return cleaned
  const fallbackCleaned = fallback
    .normalize('NFC')
    .replace(/[^a-zA-Z0-9._-]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return fallbackCleaned || 'app-project'
}

async function pathExists(candidate: string): Promise<boolean> {
  try {
    await access(candidate)
    return true
  } catch {
    return false
  }
}

function renderAppMetadataJson(targetApp: WorkspaceTargetApp, title: string): string {
  return JSON.stringify(
    {
      version: 1,
      title,
      targetApp,
      createdAt: new Date().toISOString(),
    },
    null,
    2,
  ) + '\n'
}

function renderDefaultAgentsMd(targetApp: WorkspaceTargetApp, title: string): string {
  const lines = [
    `# ${title}`,
    '',
    `- **Target App**: ${targetApp.name}`,
    ...(targetApp.bundleId ? [`- **Bundle ID**: \`${targetApp.bundleId}\``] : []),
    ...(targetApp.path ? [`- **App Path**: \`${targetApp.path}\``] : []),
    '',
    '## Control Guidelines',
    '',
    '- Prefer inspecting the Accessibility (AX) tree first via `cua` before falling back to screenshots or OCR (`webot_ocr_file`).',
    '- Stay scoped to the bound target application unless the user explicitly switches projects.',
    '- Ask for explicit human confirmation (`webot_confirm_action`) before sending messages, submitting forms, deleting items, or performing other irreversible external actions.',
    '- Store project-scoped recurring rules or scheduled workflows in `.webot/tasks.json` via `webot_task_save`.',
    '',
  ]
  return lines.join('\n')
}

/**
 * Create a unique managed project directory bound to a desktop application
 * and seed `.webot/app.json` plus a starter `AGENTS.md`.
 */
export async function prepareAppProjectDirectory(
  registry: Pick<WorkspaceRegistry, 'resolveByPath'>,
  rawTargetApp: WorkspaceTargetApp,
  requestedTitle?: string,
  options: AppProjectOptions = {},
): Promise<PreparedAppProject> {
  const targetApp = normalizeTargetApp(rawTargetApp)
  const customTitle = requestedTitle?.trim()
  const baseTitle = customTitle && customTitle.length > 0 ? customTitle : targetApp.name
  const root = resolveAppProjectsDirectory(options)
  await mkdir(root, { recursive: true })

  const baseSlug = sanitizeDirectorySlug(baseTitle, targetApp.bundleId ?? targetApp.id)
  let suffix = 1
  let projectDir = path.join(root, baseSlug)

  while (true) {
    const candidate = suffix === 1 ? path.join(root, baseSlug) : path.join(root, `${baseSlug}-${suffix}`)
    const existsOnDisk = await pathExists(candidate)
    const registered = existsOnDisk ? await registry.resolveByPath(candidate) : undefined
    if (!existsOnDisk && registered === undefined) {
      projectDir = candidate
      break
    }
    suffix += 1
  }

  const finalTitle = customTitle && customTitle.length > 0
    ? customTitle
    : suffix === 1
      ? baseTitle
      : `${baseTitle} (${suffix})`

  const metadataDir = path.join(projectDir, '.webot')
  await mkdir(metadataDir, { recursive: true })
  await writeFile(path.join(metadataDir, 'app.json'), renderAppMetadataJson(targetApp, finalTitle), 'utf8')
  await writeFile(path.join(projectDir, 'AGENTS.md'), renderDefaultAgentsMd(targetApp, finalTitle), {
    encoding: 'utf8',
    flag: 'wx',
  }).catch((error: unknown) => {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'EEXIST') return
    throw error
  })

  return {
    path: projectDir,
    title: finalTitle,
    targetApp,
  }
}
