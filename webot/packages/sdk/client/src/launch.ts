/**
 * Resolve the public SDK launch configuration to one webot subprocess.
 * @module @webot/sdk-client/launch
 */

import { existsSync, readFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import type { HarnessClientOptions } from './types.ts'

/** Default bound for a profile to answer the SDK initialize handshake. */
export const DEFAULT_INITIALIZE_TIMEOUT_MS = 10_000

/** Internal generic process launch used by the transport and fake-runtime tests. */
export interface RuntimeProcessOptions {
  command: string
  args: string[]
  cwd?: string
  /** Materialize the complete child environment when the client starts its subprocess. */
  environment: () => NodeJS.ProcessEnv
  description: string
  initializeTimeoutMs: number
  requestTimeoutMs?: number
  shutdownTimeoutMs?: number
  disposeEofGraceMs?: number
  disposeGraceMs?: number
}

/** Node argv plus internal profile patches required by one resolved webot entry. */
export interface WebotNodeLaunch {
  /** Arguments before the profile selector. */
  nodeArgs: string[]
  /** Internal patches applied below caller-supplied patches. */
  patches: string[]
  /** Environment values required by the resolved entry mode. */
  environment: NodeJS.ProcessEnv
}

interface PackageManifest {
  version?: unknown
  bin?: unknown
}

/** Read a package manifest from one resolved package.json URL. */
function manifest(url: string): PackageManifest {
  return JSON.parse(readFileSync(fileURLToPath(url), 'utf8')) as PackageManifest
}

/**
 * Resolve and version-check a webot executable from package manifests.
 * @param webotManifestUrl - resolved URL of the webot package manifest.
 * @param clientManifestUrl - resolved URL of the SDK client manifest.
 * @returns the absolute webot executable path.
 */
export function resolveWebotBinFromManifests(webotManifestUrl: string, clientManifestUrl: string): string {
  const webotManifest = manifest(webotManifestUrl)
  const clientManifest = manifest(clientManifestUrl)
  if (typeof webotManifest.version !== 'string' || webotManifest.version !== clientManifest.version) {
    throw new Error(`webot SDK client ${String(clientManifest.version)} requires the same webot version, got ${String(webotManifest.version)}`)
  }
  const bin = typeof webotManifest.bin === 'object' && webotManifest.bin !== null
    ? (webotManifest.bin as Record<string, unknown>).webot
    : webotManifest.bin
  if (typeof bin !== 'string' || bin === '') throw new Error('@webot/cli declares no webot executable')
  return resolve(dirname(fileURLToPath(webotManifestUrl)), bin)
}

/**
 * Resolve and version-check the built webot executable installed with this SDK.
 * @returns the absolute built executable path, whether or not it exists in a source checkout.
 */
export function installedWebotBin(): string {
  return resolveWebotBinFromManifests(
    import.meta.resolve('@webot/cli/package.json'),
    new URL('../package.json', import.meta.url).href,
  )
}

/**
 * Resolve the Node launch for one same-version webot package.
 * @param webotManifestUrl - resolved URL of the webot package manifest.
 * @param clientManifestUrl - resolved URL of the SDK client manifest.
 * @param sourceLoaderUrl - optional absolute tsx loader URL for deterministic tests.
 * @returns built output, or the source entry plus its compatibility patch and tsx environment.
 */
export function resolveWebotNodeLaunchFromManifests(
  webotManifestUrl: string,
  clientManifestUrl: string,
  sourceLoaderUrl?: string,
): WebotNodeLaunch {
  const bin = resolveWebotBinFromManifests(webotManifestUrl, clientManifestUrl)
  if (existsSync(bin)) return { nodeArgs: [bin], patches: [], environment: {} }

  const packageDir = dirname(fileURLToPath(webotManifestUrl))
  const sourceBin = resolve(packageDir, 'src/bin.ts')
  const sourcePatch = resolve(packageDir, 'src/sdk-source.cordis.patch.yml')
  const sourceTsconfig = resolve(packageDir, 'tsconfig.json')
  if (!existsSync(sourceBin) || !existsSync(sourcePatch) || !existsSync(sourceTsconfig)) {
    throw new Error(
      `@webot/cli is missing its built executable ${bin} and complete source launch files ${sourceBin}, ${sourcePatch}, ${sourceTsconfig}`,
    )
  }
  const loader = sourceLoaderUrl ?? import.meta.resolve('tsx/esm')
  return {
    nodeArgs: ['--import', loader, sourceBin],
    patches: [sourcePatch],
    environment: { TSX_TSCONFIG_PATH: sourceTsconfig },
  }
}

/**
 * Resolve the installed webot package to a built or source Node launch.
 * @returns the launch descriptor for the current checkout or installed package.
 */
function installedWebotNodeLaunch(): WebotNodeLaunch {
  return resolveWebotNodeLaunchFromManifests(
    import.meta.resolve('@webot/cli/package.json'),
    new URL('../package.json', import.meta.url).href,
  )
}

/**
 * Resolve caller-relative filesystem inputs and construct canonical webot argv.
 * @param options - public SDK launch options.
 * @param callerCwd - parent-process directory used for lexical resolution.
 * @returns one generic subprocess spec for the JSON-RPC transport.
 */
export function resolveWebotLaunch(
  options: HarnessClientOptions = {},
  callerCwd: string = process.cwd(),
): RuntimeProcessOptions {
  const profile = options.profile ?? 'sdk'
  const webotLaunch = options.webotBin === undefined
    ? installedWebotNodeLaunch()
    : { nodeArgs: [resolve(callerCwd, options.webotBin)], patches: [], environment: {} }
  const patches = [
    ...webotLaunch.patches,
    ...(options.patches ?? []).map(path => resolve(callerCwd, path)),
  ]
  const webotHome = options.webotHome === undefined ? undefined : resolve(callerCwd, options.webotHome)
  return {
    command: process.execPath,
    args: [...webotLaunch.nodeArgs, '--profile', profile, ...patches.flatMap(path => ['--patch', path])],
    ...options.processCwd === undefined ? {} : { cwd: resolve(callerCwd, options.processCwd) },
    environment: () => ({
      ...(options.env ?? process.env),
      ...webotLaunch.environment,
      ...webotHome === undefined ? {} : { WEBOT_HOME: webotHome },
    }),
    description: `webot profile ${JSON.stringify(profile)}`,
    initializeTimeoutMs: options.initializeTimeoutMs ?? DEFAULT_INITIALIZE_TIMEOUT_MS,
    ...options.requestTimeoutMs === undefined ? {} : { requestTimeoutMs: options.requestTimeoutMs },
    ...options.shutdownTimeoutMs === undefined ? {} : { shutdownTimeoutMs: options.shutdownTimeoutMs },
    ...options.disposeEofGraceMs === undefined ? {} : { disposeEofGraceMs: options.disposeEofGraceMs },
    ...options.disposeGraceMs === undefined ? {} : { disposeGraceMs: options.disposeGraceMs },
  }
}
