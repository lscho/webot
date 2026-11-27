/**
 * Detect whether the artifacts of a previous build still match the working tree.
 *
 * `scripts/build.ts` writes a stamp after every successful artifact build. The stamp
 * records a fingerprint of every file that can change an artifact and the public values
 * the build embedded, and `dev:web` compares both before deciding to rebuild. Client
 * bundles and the Web distribution are inside the artifact tree but deliberately outside
 * this freshness contract: the Web dev watchers rebuild both, while the Host-facing
 * artifacts and the client compiler declarations have no watcher.
 */

import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { dirname, resolve } from 'node:path'

/** Repository-relative path of the stamp written by a successful artifact build. */
export const ARTIFACT_STAMP_PATH = '.webot-build/artifact-stamp.json'

/** Stamp schema version. */
const ARTIFACT_STAMP_FORMAT = 1

/** Build scopes that produce the stamp. */
export type ArtifactStampScope = 'artifacts' | 'host-artifacts'

/** Fingerprint of the files that feed build artifacts. */
export interface ArtifactInputFingerprint {
  /** Number of input files the fingerprint covers. */
  readonly fileCount: number
  /** SHA-256 over every input path, modification time, and size. */
  readonly sha256: string
}

/** Durable record of one successful artifact build. */
export interface ArtifactStamp {
  /** Schema version of this record. */
  readonly formatVersion: number
  /** Build scope that wrote the stamp. */
  readonly scope: ArtifactStampScope
  /** Public client values the artifacts embed. */
  readonly environment: Readonly<Record<string, string>>
  /** Input fingerprint the build observed. */
  readonly inputs: ArtifactInputFingerprint
  /** ISO-8601 completion time. */
  readonly writtenAt: string
}

/** Freshness of the current artifact tree relative to its stamp. */
export interface ArtifactFreshness {
  /** True when a stamp exists and no artifact input changed since it was written. */
  readonly fresh: boolean
  /** True when a valid stamp exists, even when its fingerprint is stale. */
  readonly hasStamp: boolean
  /** Why the result has this value, for the `dev:web` startup log. */
  readonly reason: string
  /** Fingerprint of the current input set. */
  readonly inputs: ArtifactInputFingerprint
}

/** Prefix of public values embedded in browser artifacts. */
const CLIENT_ENVIRONMENT_PREFIX = 'WEBOT_CLIENT_'

/**
 * Select the public client values that can change artifact bytes.
 * @param environment - process or build environment to filter.
 * @returns defined `WEBOT_CLIENT_*` values in deterministic key order.
 */
function publicClientValues(environment: Readonly<Record<string, string | undefined>>): Record<string, string> {
  return Object.fromEntries(Object.entries(environment)
    .filter(([name, value]) => name.startsWith(CLIENT_ENVIRONMENT_PREFIX) && value !== undefined)
    .sort(([left], [right]) => left.localeCompare(right))) as Record<string, string>
}

/** Top-level directories whose contents can change build artifacts. */
const ARTIFACT_INPUT_DIRECTORIES = ['apps', 'native', 'packages', 'patches', 'scripts', 'vendor'] as const

/** Directory names that hold generated or non-artifact content at any depth. */
const IGNORED_DIRECTORY_NAMES = new Set(['coverage', 'dist', 'docs', 'lib', 'node_modules', 'test', 'tests'])

/** File suffixes that never change build artifacts. */
const IGNORED_FILE_SUFFIXES = ['.log', '.md', '.snap', '.spec.ts', '.spec.tsx', '.test.ts', '.test.tsx'] as const

/**
 * Whether a repository-root file participates in resolution or compilation.
 * @param name - file name at the repository root.
 * @returns true for package, workspace, lockfile, and TypeScript/tsdown configuration.
 */
function isRootArtifactInput(name: string): boolean {
  return name === 'cordis.yml'
    || name === 'package.json'
    || name === 'pnpm-lock.yaml'
    || name === 'pnpm-workspace.yaml'
    || name === 'tsdown.config.ts'
    || /^tsconfig.*\.json$/u.test(name)
}

/**
 * Whether a file can change build artifacts.
 * @param name - file name inside an artifact input directory.
 * @returns false for documentation, test, and snapshot files.
 */
function isArtifactInputFile(name: string): boolean {
  return !IGNORED_FILE_SUFFIXES.some(suffix => name.endsWith(suffix))
}

/**
 * Collect one directory tree's artifact inputs, skipping generated and non-artifact content.
 * @param root - repository root the paths are relative to.
 * @param directory - repository-relative directory to walk.
 * @param paths - accumulator receiving repository-relative file paths.
 */
function collectArtifactInputs(root: string, directory: string, paths: string[]): void {
  let entries
  try {
    entries = readdirSync(resolve(root, directory), { withFileTypes: true })
  } catch (error) {
    // A fixture root may omit a top-level input directory; a real checkout always has it.
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  for (const entry of entries) {
    if (entry.name.startsWith('.')) continue
    const path = `${directory}/${entry.name}`
    if (entry.isDirectory()) {
      if (!IGNORED_DIRECTORY_NAMES.has(entry.name)) collectArtifactInputs(root, path, paths)
    } else if (entry.isFile() && isArtifactInputFile(entry.name)) {
      paths.push(path)
    }
  }
}

/**
 * List every file that can change build artifacts, in deterministic order.
 * @param root - repository root to scan.
 * @returns repository-relative file paths.
 */
function artifactInputPaths(root: string): string[] {
  const paths: string[] = []
  for (const directory of ARTIFACT_INPUT_DIRECTORIES) collectArtifactInputs(root, directory, paths)
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    if (entry.isFile() && isRootArtifactInput(entry.name)) paths.push(entry.name)
  }
  return paths.sort()
}

/**
 * Fingerprint the files that can change build artifacts.
 * @param root - repository root to inspect.
 * @returns the covered file count and a digest over each path, modification time, and size.
 */
export function artifactInputFingerprint(root: string): ArtifactInputFingerprint {
  const paths = artifactInputPaths(root)
  const digest = createHash('sha256')
  for (const path of paths) {
    const stats = statSync(resolve(root, path), { throwIfNoEntry: false })
    if (stats === undefined) {
      digest.update(`${path}\0missing\0`)
      continue
    }
    digest.update(`${path}\0${stats.mtimeMs}\0${stats.size}\0`)
  }
  return { fileCount: paths.length, sha256: digest.digest('hex') }
}

/**
 * Read the artifact stamp without trusting its contents.
 * @param root - repository root containing the stamp.
 * @returns the parsed stamp, or undefined when the file is missing, unreadable, or invalid.
 */
export function readArtifactStamp(root: string): ArtifactStamp | undefined {
  let text: string
  try {
    text = readFileSync(resolve(root, ARTIFACT_STAMP_PATH), 'utf8')
  } catch {
    // A missing stamp is the normal first-build state; the caller rebuilds.
    return undefined
  }
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    // Invalid JSON cannot certify anything; the caller rebuilds.
    return undefined
  }
  return parseArtifactStamp(parsed)
}

/**
 * Validate a parsed stamp against the current schema.
 * @param value - parsed JSON value.
 * @returns the stamp, or undefined when any field is missing or malformed.
 */
function parseArtifactStamp(value: unknown): ArtifactStamp | undefined {
  if (typeof value !== 'object' || value === null) return undefined
  const record = value as Record<string, unknown>
  if (record.formatVersion !== ARTIFACT_STAMP_FORMAT) return undefined
  const scope = record.scope
  if (scope !== 'artifacts' && scope !== 'host-artifacts') return undefined
  const writtenAt = record.writtenAt
  if (typeof writtenAt !== 'string') return undefined
  const environment = record.environment
  if (typeof environment !== 'object' || environment === null) return undefined
  for (const [name, entry] of Object.entries(environment)) {
    if (!name.startsWith(CLIENT_ENVIRONMENT_PREFIX) || typeof entry !== 'string') return undefined
  }
  const inputs = record.inputs
  if (typeof inputs !== 'object' || inputs === null) return undefined
  const fingerprint = inputs as Record<string, unknown>
  if (!Number.isSafeInteger(fingerprint.fileCount) || Number(fingerprint.fileCount) < 0) return undefined
  if (typeof fingerprint.sha256 !== 'string' || !/^[0-9a-f]{64}$/u.test(fingerprint.sha256)) return undefined
  return {
    formatVersion: ARTIFACT_STAMP_FORMAT,
    scope,
    environment: environment as Record<string, string>,
    inputs: { fileCount: Number(fingerprint.fileCount), sha256: fingerprint.sha256 },
    writtenAt,
  }
}

/**
 * Record a successful artifact build against the current input fingerprint.
 * @param root - repository root containing the artifacts.
 * @param scope - build scope that produced them.
 * @param environment - environment the build embedded in the artifacts.
 * @returns the stamp written to disk.
 */
export function writeArtifactStamp(
  root: string,
  scope: ArtifactStampScope,
  environment: Readonly<Record<string, string | undefined>>,
): ArtifactStamp {
  const stamp: ArtifactStamp = {
    formatVersion: ARTIFACT_STAMP_FORMAT,
    scope,
    environment: publicClientValues(environment),
    inputs: artifactInputFingerprint(root),
    writtenAt: new Date().toISOString(),
  }
  const path = resolve(root, ARTIFACT_STAMP_PATH)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(stamp, null, 2)}\n`)
  return stamp
}

/**
 * Remove the artifact stamp, so a failed or partial build cannot certify its artifacts.
 * @param root - repository root containing the stamp.
 */
export function removeArtifactStamp(root: string): void {
  rmSync(resolve(root, ARTIFACT_STAMP_PATH), { force: true })
}

/**
 * Compare the artifact stamp with the current working tree and public environment.
 * @param root - repository root to inspect.
 * @param environment - environment the current artifacts must embed.
 * @returns whether the stamped build is current, whether a valid stamp exists, and why.
 */
export function inspectArtifactFreshness(
  root: string,
  environment: Readonly<Record<string, string | undefined>>,
): ArtifactFreshness {
  const inputs = artifactInputFingerprint(root)
  const stamp = readArtifactStamp(root)
  if (stamp === undefined) {
    return { fresh: false, hasStamp: false, reason: `no artifact stamp at ${ARTIFACT_STAMP_PATH}`, inputs }
  }
  const expected = publicClientValues(environment)
  const names = [...new Set([...Object.keys(stamp.environment), ...Object.keys(expected)])].sort()
  if (names.some(name => stamp.environment[name] !== expected[name])) {
    return { fresh: false, hasStamp: true, reason: 'public client values changed since the last build', inputs }
  }
  if (stamp.inputs.fileCount !== inputs.fileCount || stamp.inputs.sha256 !== inputs.sha256) {
    return { fresh: false, hasStamp: true, reason: 'artifact inputs changed since the last build', inputs }
  }
  return { fresh: true, hasStamp: true, reason: `artifact inputs match the ${stamp.scope} build`, inputs }
}
