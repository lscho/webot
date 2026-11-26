import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, expect, it } from 'vitest'
import { DESKTOP_HOST_PACKAGE, DESKTOP_HOST_RUNTIME_FILES } from '../src/core-package-set.ts'
import { DESKTOP_RUNTIME_FILE, readDesktopRuntime, runtimePath, verifyDesktopRuntime, writeDesktopRuntime, writeDesktopRuntimeAsync } from '../src/runtime-tree.ts'
import { runtimeFixture } from './runtime-fixture.ts'

const roots: string[] = []
function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'desktop-runtime-'))
  roots.push(root)
  runtimeFixture(join(root, 'webot'))
  return root
}
afterEach(() => { for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true }) })

it('seals final file bytes identically with concurrent and synchronous inventory', async () => {
  const webot = join(fixture(), 'webot')
  const original = readDesktopRuntime(webot)
  const names = original.sharedPackages.map(entry => entry.name)
  writeFileSync(join(webot, 'extra.bin'), Buffer.from([0, 1, 255]))
  writeFileSync(join(webot, 'package.json'), '{"type":"module","private":true}\n')
  const expected = writeDesktopRuntime(webot, original.release, names)
  const expectedBytes = readFileSync(join(webot, DESKTOP_RUNTIME_FILE))
  expect(await writeDesktopRuntimeAsync(webot, original.release, names)).toEqual(expected)
  expect(readFileSync(join(webot, DESKTOP_RUNTIME_FILE))).toEqual(expectedBytes)
  expect(await verifyDesktopRuntime(webot, original.release.version)).toEqual(expected)
})

it.each(['manifest', 'link'])('leaves the descriptor unchanged when concurrent sealing rejects a %s', async (failure) => {
  const webot = join(fixture(), 'webot')
  const original = readDesktopRuntime(webot)
  const before = readFileSync(join(webot, DESKTOP_RUNTIME_FILE))
  if (failure === 'manifest') writeFileSync(join(webot, 'node_modules', DESKTOP_HOST_PACKAGE, 'package.json'), '{}')
  else symlinkSync(join(webot, 'node_modules'), join(webot, 'outside'), process.platform === 'win32' ? 'junction' : 'dir')
  await expect(writeDesktopRuntimeAsync(webot, original.release, original.sharedPackages.map(entry => entry.name))).rejects.toThrow()
  expect(readFileSync(join(webot, DESKTOP_RUNTIME_FILE))).toEqual(before)
})

it('verifies a runtime after relocation without depending on build paths', async () => {
  const root = fixture()
  const before = await verifyDesktopRuntime(join(root, 'webot'), '1.0.0')
  cpSync(join(root, 'webot'), join(root, 'moved'), { recursive: true })
  expect(await verifyDesktopRuntime(join(root, 'moved'), '1.0.0')).toEqual(before)
})
it.each(['changed', 'same-size', 'extra', 'missing'])('checks %s runtime bytes only during build verification', async (operation) => {
  const webot = join(fixture(), 'webot')
  const before = readDesktopRuntime(webot)
  if (operation === 'changed') writeFileSync(join(webot, 'package.json'), '{}')
  if (operation === 'same-size') writeFileSync(join(webot, 'package.json'), '{"type":"Module"}\n')
  if (operation === 'extra') writeFileSync(join(webot, 'extra'), '')
  if (operation === 'missing') rmSync(join(webot, 'package.json'))
  expect(readDesktopRuntime(webot)).toEqual(before)
  await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow(/integrity/u)
})
it('rejects filesystem links and incompatible targets', async () => {
  const webot = join(fixture(), 'webot')
  await expect(verifyDesktopRuntime(webot, '1.0.0', { platform: process.platform, arch: 'wrong' })).rejects.toThrow(/incompatible/u)
  symlinkSync(join(webot, 'node_modules'), join(webot, 'outside'), process.platform === 'win32' ? 'junction' : 'dir')
  expect(readDesktopRuntime(webot).release.version).toBe('1.0.0')
  await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow(/unsupported filesystem/u)
})
it('reads file inventory records unchanged during startup', () => {
  const webot = join(fixture(), 'webot')
  const path = join(webot, DESKTOP_RUNTIME_FILE)
  const descriptor = JSON.parse(readFileSync(path, 'utf8')) as { files: unknown[] }
  descriptor.files.unshift({ path: '../outside', bytes: -1.5, sha256: 'unchecked', executable: 'unchecked' })
  writeFileSync(path, JSON.stringify(descriptor))
  expect(readDesktopRuntime(webot).files).toEqual(descriptor.files)
})
it.each(['missing', 'directory'])('checks a %s Host entry only during build verification', async (operation) => {
  const webot = join(fixture(), 'webot')
  const path = join(webot, 'node_modules', DESKTOP_HOST_PACKAGE, DESKTOP_HOST_RUNTIME_FILES[0])
  rmSync(path)
  if (operation === 'directory') mkdirSync(path)
  expect(readDesktopRuntime(webot).release.version).toBe('1.0.0')
  await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow(/integrity/u)
})
it('checks the bundled version only during build verification', async () => {
  const webot = join(fixture(), 'webot')
  expect(readDesktopRuntime(webot).release.version).toBe('1.0.0')
  await expect(verifyDesktopRuntime(webot, '2.0.0')).rejects.toThrow(/bundled 1\.0\.0 is not the expected 2\.0\.0/u)
})
it.each([
  { schemaVersion: 2 },
  { platform: 'other' },
  { arch: 'other' },
  { release: { schemaVersion: 2 } },
  { release: { hostProtocolVersion: 999 } },
  { release: { nodeVersion: 'invalid' } },
  { release: { pnpmVersion: 'invalid' } },
])('checks release compatibility only during build verification: %j', async (patch) => {
  const webot = join(fixture(), 'webot')
  const path = join(webot, DESKTOP_RUNTIME_FILE)
  const original = readDesktopRuntime(webot)
  const descriptor = { ...original, ...patch, release: { ...original.release, ...patch.release } }
  writeFileSync(path, JSON.stringify(descriptor))
  expect(readDesktopRuntime(webot)).toEqual(descriptor)
  await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow(/invalid|incompatible/u)
})
it.each(['missing', 'invalid-json', 'mismatched'])('checks %s shared manifests only during build verification', async (operation) => {
  const webot = join(fixture(), 'webot')
  const before = readDesktopRuntime(webot)
  const path = join(webot, 'node_modules', DESKTOP_HOST_PACKAGE, 'package.json')
  if (operation === 'missing') rmSync(path)
  else writeFileSync(path, operation === 'invalid-json' ? '{' : '{}')
  expect(readDesktopRuntime(webot)).toEqual(before)
  await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow()
})
it('rejects a descriptor that maps a shared package outside node_modules', async () => {
  const webot = join(fixture(), 'webot')
  const path = join(webot, DESKTOP_RUNTIME_FILE)
  const descriptor = JSON.parse(readFileSync(path, 'utf8')) as { sharedPackages: { path: string }[] }
  descriptor.sharedPackages[0]!.path = '../outside'
  writeFileSync(path, JSON.stringify(descriptor))
  await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow(/shared package record/u)
})
it('verifies recorded executable permissions only on Unix', async () => {
  const webot = join(fixture(), 'webot')
  const path = join(webot, DESKTOP_RUNTIME_FILE)
  const descriptor = JSON.parse(readFileSync(path, 'utf8')) as { files: { executable: boolean }[] }
  descriptor.files[0]!.executable = !descriptor.files[0]!.executable
  writeFileSync(path, JSON.stringify(descriptor))
  if (process.platform === 'win32') await expect(verifyDesktopRuntime(webot, '1.0.0')).resolves.toMatchObject(descriptor)
  else await expect(verifyDesktopRuntime(webot, '1.0.0')).rejects.toThrow(/integrity/u)
})
it.each(['../outside', '/absolute', 'C:/absolute', 'a\\b', 'a//b', './a'])('rejects nonportable path %s', (path) => {
  expect(() => runtimePath('/runtime', path)).toThrow(/invalid relative path/u)
})
