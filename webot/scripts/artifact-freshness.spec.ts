import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import {
  ARTIFACT_STAMP_PATH,
  artifactInputFingerprint,
  inspectArtifactFreshness,
  readArtifactStamp,
  removeArtifactStamp,
  writeArtifactStamp,
} from './artifact-freshness.ts'

function write(path: string, content: string): void {
  mkdirSync(dirname(path), { recursive: true })
  writeFileSync(path, content)
}

function fixture(): string {
  const root = mkdtempSync(join(tmpdir(), 'webot-artifact-freshness-'))
  write(join(root, 'package.json'), '{"version":"1.2.3"}\n')
  write(join(root, 'packages/client/example/src/index.ts'), 'export {}\n')
  return root
}

/** Public values the fixture builds and checks with. */
const environment = { PATH: '/bin', WEBOT_CLIENT_VERSION: '1.2.3' }

describe('artifact freshness', () => {
  it('fingerprints only files that can change artifacts', () => {
    const root = fixture()
    try {
      write(join(root, 'packages/client/example/lib/client.js'), 'generated\n')
      write(join(root, 'packages/client/example/tests/basic.spec.ts'), 'test\n')
      write(join(root, 'apps/web/dist/index.html'), '<main></main>\n')
      write(join(root, 'docs/guide.md'), '# guide\n')
      write(join(root, 'README.md'), '# readme\n')

      expect(artifactInputFingerprint(root).fileCount).toBe(2)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('invalidates the stamp when an input changes but not when generated output changes', () => {
    const root = fixture()
    try {
      const stamp = writeArtifactStamp(root, 'artifacts', environment)
      expect(stamp.inputs.fileCount).toBe(2)
      expect(inspectArtifactFreshness(root, environment)).toMatchObject({ fresh: true, hasStamp: true })

      write(join(root, 'packages/client/example/lib/client.js'), 'generated again\n')
      expect(inspectArtifactFreshness(root, environment).fresh).toBe(true)

      write(join(root, 'packages/client/example/src/index.ts'), 'export const value = 1\n')
      expect(inspectArtifactFreshness(root, environment)).toMatchObject({ fresh: false, hasStamp: true })

      removeArtifactStamp(root)
      expect(readArtifactStamp(root)).toBeUndefined()
      expect(inspectArtifactFreshness(root, environment)).toMatchObject({ fresh: false, hasStamp: false })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('invalidates the stamp when a public client value changes', () => {
    const root = fixture()
    try {
      writeArtifactStamp(root, 'artifacts', { WEBOT_CLIENT_VERSION: '1.2.2' })
      expect(inspectArtifactFreshness(root, { WEBOT_CLIENT_VERSION: '1.2.3' })).toMatchObject({
        fresh: false,
        hasStamp: true,
        reason: 'public client values changed since the last build',
      })
      expect(inspectArtifactFreshness(root, { WEBOT_CLIENT_VERSION: '1.2.2' }).fresh).toBe(true)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('ignores a malformed stamp', () => {
    const root = fixture()
    try {
      write(join(root, ARTIFACT_STAMP_PATH), '{"formatVersion":2}\n')
      expect(readArtifactStamp(root)).toBeUndefined()
      expect(inspectArtifactFreshness(root, environment)).toMatchObject({ fresh: false, hasStamp: false })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
