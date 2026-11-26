import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { inspectWebotPackageLicenses } from './verify-webot-package-licenses.ts'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

function writeManifest(root: string, file: string, manifest: Record<string, unknown>): void {
  const path = join(root, file)
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, `${JSON.stringify(manifest, null, 2)}\n`)
}

function createWorkspace(): string {
  const root = mkdtempSync(join(tmpdir(), 'webot-package-licenses-'))
  roots.push(root)
  writeManifest(root, 'package.json', {
    name: '@webot/root',
    license: 'MIT',
    workspaces: ['apps/*', 'packages/*/*', 'vendor/*'],
  })
  return root
}

describe('Webot package license gate', () => {
  it('checks root, unhyphenated CLI, and webot-prefixed package names while ignoring other families', () => {
    const root = createWorkspace()
    writeManifest(root, 'apps/cli/package.json', { name: '@webot/cli', license: 'MIT' })
    writeManifest(root, 'packages/core/agent/package.json', {
      name: '@webot/agent',
      license: 'BSD-3-Clause',
    })
    writeManifest(root, 'vendor/cordis/package.json', {
      name: '@webot/cordis',
      license: 'BSD-3-Clause',
    })

    expect(inspectWebotPackageLicenses(root)).toEqual({
      packageCount: 3,
      failures: [
        'packages/core/agent/package.json: @webot/agent must declare "license": "MIT"; found "BSD-3-Clause".',
      ],
    })
  })

  it('rejects a missing license declaration', () => {
    const root = createWorkspace()
    writeManifest(root, 'packages/core/agent/package.json', { name: '@webot/agent' })

    expect(inspectWebotPackageLicenses(root).failures).toEqual([
      'packages/core/agent/package.json: @webot/agent must declare "license": "MIT"; found undefined.',
    ])
  })
})
