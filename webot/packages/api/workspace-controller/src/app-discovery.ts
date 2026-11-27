import { execFile } from 'node:child_process'
import type { AvailableControlApp } from './types.ts'

const APP_DISCOVERY_TIMEOUT_MS = 10_000
const MAX_BUFFER_BYTES = 8 * 1024 * 1024

/** Runtime hooks for testing macOS application enumeration without spawning `osascript`. */
export interface AppDiscoveryInternals {
  readonly platform?: NodeJS.Platform
  readonly runJxa?: (script: string, signal?: AbortSignal) => Promise<string>
}

interface RawDiscoveredApp {
  readonly id?: unknown
  readonly name?: unknown
  readonly bundleId?: unknown
  readonly path?: unknown
  readonly executablePath?: unknown
  readonly running?: unknown
  readonly pid?: unknown
  readonly iconDataUrl?: unknown
}

function asRawDiscoveredApp(value: unknown): RawDiscoveredApp | undefined {
  return typeof value === 'object' && value !== null ? value : undefined
}

const MACOS_DISCOVERY_JXA = `
ObjC.import('AppKit')
ObjC.import('Foundation')
ObjC.import('ImageIO')
ObjC.import('CoreGraphics')

function run() {
  const ws = $.NSWorkspace.sharedWorkspace
  const fm = $.NSFileManager.defaultManager
  const home = ObjC.unwrap($.NSHomeDirectory())

  function str(val) {
    if (!val) return undefined
    const unwrapped = ObjC.unwrap(val)
    return typeof unwrapped === 'string' && unwrapped.length > 0 ? unwrapped : undefined
  }

  function shrinkCG(cg) {
    if (!cg) return undefined
    const cs = $.CGColorSpaceCreateDeviceRGB()
    const ctx = $.CGBitmapContextCreate(undefined, 64, 64, 8, 256, cs, $.kCGImageAlphaPremultipliedLast)
    if (!ctx) return undefined
    $.CGContextSetInterpolationQuality(ctx, $.kCGInterpolationHigh)
    $.CGContextDrawImage(ctx, $.CGRectMake(0, 0, 64, 64), cg)
    const scaled = $.CGBitmapContextCreateImage(ctx)
    if (!scaled) return undefined
    const rep = $.NSBitmapImageRep.alloc.initWithCGImage(scaled)
    const data = rep.representationUsingTypeProperties($.NSBitmapImageFileTypePNG, $({}))
    if (!data) return undefined
    const b64 = ObjC.unwrap(data.base64EncodedStringWithOptions(0))
    return typeof b64 === 'string' && b64.length > 0 ? ('data:image/png;base64,' + b64) : undefined
  }

  function iconDataUrl(nsApp, appPath) {
    try {
      if (appPath) {
        const bundle = $.NSBundle.bundleWithPath($(appPath))
        if (bundle) {
          const info = bundle.infoDictionary
          let iconName = info ? str(info.objectForKey($('CFBundleIconFile'))) : undefined
          iconName = iconName ? iconName.replace(/\\.icns$/i, '') : 'AppIcon'
          const icnsPath = bundle.pathForResourceOfType($(iconName), $('icns'))
          if (icnsPath) {
            const src = $.CGImageSourceCreateWithURL($.NSURL.fileURLWithPath(icnsPath), $())
            if (src && $.CGImageSourceGetCount(src) > 0) {
              const png = shrinkCG($.CGImageSourceCreateImageAtIndex(src, 0, $()))
              if (png) return png
            }
          }
        }
      }
      let image = appPath ? ws.iconForFile($(appPath)) : null
      if (!image && nsApp) image = nsApp.icon
      if (!image) return undefined
      const tiff = image.TIFFRepresentation
      if (!tiff) return undefined
      const src = $.CGImageSourceCreateWithData(tiff, $())
      if (!src || $.CGImageSourceGetCount(src) === 0) return undefined
      return shrinkCG($.CGImageSourceCreateImageAtIndex(src, 0, $()))
    } catch (e) {
      return undefined
    }
  }

  const byKey = new Map()
  const pathToKey = new Map()

  function keyFor(bundleId, appPath, name) {
    if (bundleId) return 'bid:' + bundleId.toLowerCase()
    if (appPath) return 'path:' + appPath
    return 'name:' + name
  }

  function upsert(entry) {
    const kByPath = entry.path ? pathToKey.get(entry.path) : undefined
    const kPrimary = keyFor(entry.bundleId, entry.path, entry.name)
    const k = kByPath || kPrimary
    const existing = byKey.get(k)
    if (existing) {
      if (entry.running) {
        existing.running = true
        if (typeof entry.pid === 'number') existing.pid = entry.pid
      }
      if (!existing.bundleId && entry.bundleId) existing.bundleId = entry.bundleId
      if (!existing.path && entry.path) existing.path = entry.path
      if (!existing.executablePath && entry.executablePath) existing.executablePath = entry.executablePath
      if (!existing.iconDataUrl && entry.iconDataUrl) existing.iconDataUrl = entry.iconDataUrl
      if (entry.path) pathToKey.set(entry.path, k)
      return
    }
    byKey.set(k, entry)
    if (entry.path) pathToKey.set(entry.path, k)
  }

  const runningApps = ObjC.unwrap(ws.runningApplications) || []
  for (let i = 0; i < runningApps.length; i++) {
    const app = runningApps[i]
    if (app.activationPolicy !== $.NSApplicationActivationPolicyRegular) continue
    const name = str(app.localizedName)
    if (!name) continue
    const bundleId = str(app.bundleIdentifier)
    const appPath = app.bundleURL ? str(app.bundleURL.path) : undefined
    const executablePath = app.executableURL ? str(app.executableURL.path) : undefined
    const id = bundleId || appPath || name
    upsert({
      id,
      name,
      bundleId,
      path: appPath,
      executablePath,
      running: true,
      pid: Number(app.processIdentifier),
      iconDataUrl: iconDataUrl(app, appPath),
    })
  }

  const roots = [
    '/Applications',
    '/System/Applications',
    '/System/Applications/Utilities',
    home + '/Applications',
  ]

  function readAppAt(fullPath, fallbackName) {
    const bundle = $.NSBundle.bundleWithPath($(fullPath))
    const info = bundle ? bundle.infoDictionary : null
    const bundleId = bundle ? str(bundle.bundleIdentifier) : undefined
    let displayName = info ? (str(info.objectForKey($('CFBundleDisplayName'))) || str(info.objectForKey($('CFBundleName')))) : undefined
    if (!displayName) {
      displayName = fallbackName.endsWith('.app') ? fallbackName.slice(0, -4) : fallbackName
    }
    if (!displayName) return
    const executablePath = bundle && bundle.executablePath ? str(bundle.executablePath) : undefined
    const id = bundleId || fullPath
    upsert({
      id,
      name: displayName,
      bundleId,
      path: fullPath,
      executablePath,
      running: false,
      iconDataUrl: iconDataUrl(null, fullPath),
    })
  }

  function scanDir(dir, depth) {
    const rawItems = fm.contentsOfDirectoryAtPathError($(dir), null)
    if (!rawItems) return
    const items = ObjC.unwrap(rawItems) || []
    for (let i = 0; i < items.length; i++) {
      const entryName = str(items[i])
      if (!entryName || entryName.startsWith('.')) continue
      const fullPath = dir + '/' + entryName
      if (entryName.endsWith('.app')) {
        readAppAt(fullPath, entryName)
      } else if (depth < 1) {
        const isDir = Ref()
        if (fm.fileExistsAtPathIsDirectory($(fullPath), isDir) && isDir[0]) {
          scanDir(fullPath, depth + 1)
        }
      }
    }
  }

  for (let i = 0; i < roots.length; i++) {
    scanDir(roots[i], 0)
  }

  return JSON.stringify(Array.from(byKey.values()))
}
`

function execJxa(script: string, signal?: AbortSignal): Promise<string> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('The operation was aborted', 'AbortError'))
      return
    }
    execFile(
      '/usr/bin/osascript',
      ['-l', 'JavaScript', '-e', script],
      {
        encoding: 'utf8',
        maxBuffer: MAX_BUFFER_BYTES,
        timeout: APP_DISCOVERY_TIMEOUT_MS,
        signal,
      },
      (error, stdout, stderr) => {
        if (error) {
          const message = stderr.trim() || error.message
          reject(new Error(`failed to enumerate macOS applications: ${message}`, { cause: error }))
          return
        }
        resolve(stdout)
      },
    )
  })
}

function nonEmptyString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim().length > 0 ? value.trim() : undefined
}

function normalizeDiscoveredApps(raw: unknown): AvailableControlApp[] {
  if (!Array.isArray(raw)) return []
  const apps: AvailableControlApp[] = []
  const seen = new Set<string>()
  for (const item of raw) {
    const record = asRawDiscoveredApp(item)
    if (!record) continue
    const name = nonEmptyString(record.name)
    if (!name) continue
    const bundleId = nonEmptyString(record.bundleId)
    const appPath = nonEmptyString(record.path)
    const executablePath = nonEmptyString(record.executablePath)
    const id = nonEmptyString(record.id) ?? bundleId ?? appPath ?? name
    if (seen.has(id)) continue
    seen.add(id)
    const iconDataUrl =
      typeof record.iconDataUrl === 'string' && record.iconDataUrl.startsWith('data:image/')
        ? record.iconDataUrl
        : undefined
    const pid = typeof record.pid === 'number' && Number.isInteger(record.pid) && record.pid > 0
      ? record.pid
      : undefined
    apps.push({
      id,
      name,
      ...(bundleId ? { bundleId } : {}),
      ...(appPath ? { path: appPath } : {}),
      ...(executablePath ? { executablePath } : {}),
      running: record.running === true,
      ...(pid !== undefined ? { pid } : {}),
      ...(iconDataUrl ? { iconDataUrl } : {}),
    })
  }
  apps.sort((a, b) => {
    if (a.running !== b.running) return a.running ? -1 : 1
    return a.name.localeCompare(b.name, 'zh-CN')
  })
  return apps
}

/** Enumerate running and installed desktop applications available for control projects. */
export async function listAvailableControlApps(
  signal?: AbortSignal,
  internals: AppDiscoveryInternals = {},
): Promise<readonly AvailableControlApp[]> {
  const platform = internals.platform ?? process.platform
  if (platform !== 'darwin' && internals.runJxa === undefined) {
    return []
  }
  const runJxa = internals.runJxa ?? execJxa
  const output = await runJxa(MACOS_DISCOVERY_JXA, signal)
  const trimmed = output.trim()
  if (!trimmed) return []
  const parsed: unknown = JSON.parse(trimmed)
  return normalizeDiscoveredApps(parsed)
}
