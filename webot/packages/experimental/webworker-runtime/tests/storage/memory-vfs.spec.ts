/**
 * The identity, timestamp, link, mutation, and durability-sink guarantees
 * MemoryVfs owes its consumers, asserted directly rather than through the
 * `node:fs` bridge.
 *
 * `webot-fs-local` builds a version token from `dev:ino:size:mtimeNs:ctimeNs` and
 * refuses a write whose token moved since it read. Two properties carry that:
 * `ino` identifies the entry at a path, and `mtimeMs` moves on every write. The
 * timestamp cases freeze the clock, because these writes are in memory and two
 * revisions routinely land in the same millisecond — a real-clock test passes
 * whether or not the strict increment exists.
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { MemoryVfs } from '../../src/storage/memory.ts'
import type { VfsBigIntStats, VfsMutation, VfsMutationSink, VfsStats } from '../../src/storage/types.ts'

const identity = (vfs: MemoryVfs, path: string): bigint =>
  (vfs.statSync(path, { bigint: true }) as VfsBigIntStats).ino

const linkCount = (vfs: MemoryVfs, path: string): bigint =>
  (vfs.statSync(path, { bigint: true }) as VfsBigIntStats).nlink

const modified = (vfs: MemoryVfs, path: string): number => (vfs.statSync(path) as VfsStats).mtimeMs

afterEach(() => { vi.restoreAllMocks() })

describe('entry identity', () => {
  it('distinguishes paths and holds each identity across repeated stats', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/one.txt', 'one')
    vfs.seed('/webot/two.txt', 'two')
    const first = identity(vfs, '/webot/one.txt')
    expect(identity(vfs, '/webot/two.txt')).not.toBe(first)
    expect(identity(vfs, '/webot/one.txt')).toBe(first)
  })

  it('forgets the identities under a directory removed as a subtree', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/skills/git/SKILL.md', '# git\n')
    const before = identity(vfs, '/webot/skills/git/SKILL.md')
    vfs.rmSync('/webot/skills', { recursive: true })
    vfs.seed('/webot/skills/git/SKILL.md', '# git rebuilt\n')
    expect(identity(vfs, '/webot/skills/git/SKILL.md')).not.toBe(before)
  })

  it('moves the source identity when a file replaces another path', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/from.txt', 'moved')
    vfs.seed('/webot/to.txt', 'replaced')
    const [source, destination] = [identity(vfs, '/webot/from.txt'), identity(vfs, '/webot/to.txt')]
    vfs.renameSync('/webot/from.txt', '/webot/to.txt')
    const renamed = identity(vfs, '/webot/to.txt')
    expect(vfs.readFileSync('/webot/to.txt', 'utf8')).toBe('moved')
    expect([renamed === source, renamed === destination]).toEqual([true, false])
  })
})

describe('modification time', () => {
  it('hydrates explicit metadata without confusing timestamps with permission bits', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/restored', 'value', { mode: 0o600, mtimeMs: 1_600_000_000_000 })
    vfs.seedDirectory('/webot/restored-directory', { mode: 0o700, mtimeMs: 1_600_000_000_001 })
    const stats = vfs.statSync('/webot/restored') as VfsStats
    const directory = vfs.statSync('/webot/restored-directory') as VfsStats
    expect([stats.mode & 0o777, stats.mtimeMs]).toEqual([0o600, 1_600_000_000_000])
    expect([directory.mode & 0o777, directory.mtimeMs]).toEqual([0o700, 1_600_000_000_001])
  })

  it('advances on every write even while the clock stands still', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const vfs = new MemoryVfs()
    vfs.seed('/webot/log.jsonl', 'first\n')
    const seeded = modified(vfs, '/webot/log.jsonl')
    vfs.writeFileSync('/webot/log.jsonl', 'second\n')
    const written = modified(vfs, '/webot/log.jsonl')
    vfs.appendFileSync('/webot/log.jsonl', 'third\n')
    const appended = modified(vfs, '/webot/log.jsonl')
    vfs.truncateSync('/webot/log.jsonl', 6)
    const truncated = modified(vfs, '/webot/log.jsonl')
    expect([written > seeded, appended > written, truncated > appended]).toEqual([true, true, true])
    // One millisecond per revision: the increment is the minimum that separates
    // two tokens, not a coarser bump that would skew a real timestamp.
    expect(truncated - seeded).toBe(3)
  })

  it('takes the clock once the clock has passed the entry', () => {
    const clock = vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const vfs = new MemoryVfs()
    vfs.seed('/webot/log.jsonl', 'first\n')
    clock.mockReturnValue(1_700_000_005_000)
    vfs.writeFileSync('/webot/log.jsonl', 'second\n')
    expect(modified(vfs, '/webot/log.jsonl')).toBe(1_700_000_005_000)
  })

  it('extends truncation with zero bytes', async () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/file', new Uint8Array([1, 2]))
    vfs.truncateSync('/webot/file', 5)
    expect([...vfs.readFileSync('/webot/file') as Uint8Array]).toEqual([1, 2, 0, 0, 0])
    const handle = vfs.open('/webot/file', 'r+')
    await handle.truncate(7)
    expect([...vfs.readFileSync('/webot/file') as Uint8Array]).toEqual([1, 2, 0, 0, 0, 0, 0])
  })

  it('advances a directory only when its immediate entry set changes', () => {
    vi.spyOn(Date, 'now').mockReturnValue(1_700_000_000_000)
    const vfs = new MemoryVfs()
    vfs.seedDirectory('/webot/workspace')
    const empty = modified(vfs, '/webot/workspace')
    vfs.writeFileSync('/webot/workspace/file.txt', 'one')
    const created = modified(vfs, '/webot/workspace')
    vfs.writeFileSync('/webot/workspace/file.txt', 'two')
    const rewritten = modified(vfs, '/webot/workspace')
    vfs.rmSync('/webot/workspace/file.txt')
    const removed = modified(vfs, '/webot/workspace')
    expect([created > empty, rewritten === created, removed > rewritten]).toEqual([true, true, true])
  })
})

describe('mutation publication', () => {
  it('publishes only committed runtime changes and keeps image seeding silent', () => {
    const vfs = new MemoryVfs()
    const mutations: VfsMutation[] = []
    vfs.subscribe((mutation) => { mutations.push(mutation) })
    vfs.seed('/webot/seeded.txt', 'seeded')
    expect(mutations).toEqual([])
    vfs.writeFileSync('/webot/seeded.txt', 'changed')
    vfs.mkdirSync('/webot/created')
    vfs.chmodSync('/webot/created', 0o700)
    vfs.renameSync('/webot/seeded.txt', '/webot/renamed.txt')
    vfs.rmSync('/webot/created', { recursive: true })
    expect(mutations.map(mutation => ({
      kind: mutation.kind,
      path: mutation.path,
      ...mutation.kind === 'write' ? { entryChanged: mutation.entryChanged } : {},
      ...mutation.kind === 'chmod' ? { mode: mutation.mode } : {},
    }))).toEqual([
      { kind: 'write', path: '/webot/seeded.txt', entryChanged: false },
      { kind: 'mkdir', path: '/webot/created' },
      { kind: 'chmod', path: '/webot/created', mode: 0o700 },
      { kind: 'remove', path: '/webot/seeded.txt' },
      { kind: 'write', path: '/webot/renamed.txt', entryChanged: true },
      { kind: 'remove', path: '/webot/created' },
    ])
    const renamed = mutations[4]
    expect(renamed?.kind === 'write' && new TextDecoder().decode(renamed.bytes)).toBe('changed')
    expect(() => { vfs.writeFileSync('/missing/file', 'no') }).toThrow(/ENOENT/)
    expect(mutations).toHaveLength(6)
  })

  it('contains a faulty observer and lets disposal stop later notifications', () => {
    const vfs = new MemoryVfs()
    vfs.seedDirectory('/webot')
    const reported = vi.spyOn(console, 'error').mockImplementation(() => {})
    const first = vfs.subscribe(() => { throw new Error('observer failed') })
    const seen: string[] = []
    const second = vfs.subscribe((mutation) => { seen.push(mutation.path) })
    vfs.writeFileSync('/webot/one', '1')
    first()
    second()
    vfs.writeFileSync('/webot/two', '2')
    expect(seen).toEqual(['/webot/one'])
    expect(reported).toHaveBeenCalledOnce()
  })

  it('feeds the same complete mutations to a durable sink and live subscribers', async () => {
    const recorded: VfsMutation[] = []
    let flushes = 0
    const sink: VfsMutationSink = {
      record: (mutation) => { recorded.push(mutation) },
      flush: async () => { flushes += 1 },
    }
    const vfs = new MemoryVfs({ sink })
    vfs.seedDirectory('/webot')
    const observed: VfsMutation[] = []
    vfs.subscribe((mutation) => { observed.push(mutation) })
    vfs.writeFileSync('/webot/log', 'a')
    vfs.appendFileSync('/webot/log', 'bc')
    await vfs.flush()
    expect(observed).toEqual(recorded)
    expect(observed[0]).toBe(recorded[0])
    expect(recorded[0]).toMatchObject({ kind: 'write', path: '/webot/log', mode: 0o644, entryChanged: true })
    expect(recorded[1]).toMatchObject({ kind: 'write', path: '/webot/log', mode: 0o644, entryChanged: false, appendedFrom: 1 })
    expect(recorded[1]?.kind === 'write' && new TextDecoder().decode(recorded[1].bytes)).toBe('abc')
    expect(flushes).toBe(1)
  })

  it('publishes descriptor writes at the file identity current path', () => {
    const mutations: VfsMutation[] = []
    const vfs = new MemoryVfs()
    vfs.seed('/webot/source', 'old')
    const descriptor = vfs.openFileSync('/webot/source', 'r+')
    vfs.subscribe((mutation) => { mutations.push(mutation) })
    vfs.renameSync('/webot/source', '/webot/destination')
    mutations.length = 0
    descriptor.write(0, new TextEncoder().encode('new'))
    expect(mutations.map(mutation => mutation.path)).toEqual(['/webot/destination'])
    expect(vfs.readFileSync('/webot/destination', 'utf8')).toBe('new')
    vfs.unlinkSync('/webot/destination')
    mutations.length = 0
    descriptor.write(0, new TextEncoder().encode('detached'))
    expect(mutations).toEqual([])
    expect(new TextDecoder().decode(descriptor.read(0, descriptor.stat().size))).toBe('detached')
  })

  it('reports the path identity through a BigInt file handle stat', async () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/session.lock', '')
    const handle = vfs.open('/webot/session.lock', 'w')
    const held = await handle.stat({ bigint: true }) as VfsBigIntStats
    const current = vfs.statSync('/webot/session.lock', { bigint: true }) as VfsBigIntStats

    expect([held.dev, held.ino]).toEqual([current.dev, current.ino])
    await handle.chmod(0o600)
    expect((vfs.statSync('/webot/session.lock') as VfsStats).mode & 0o777).toBe(0o600)
    await handle.close()
  })

  it('decomposes a directory rename into replayable destination state', () => {
    const recorded: VfsMutation[] = []
    const vfs = new MemoryVfs({
      sink: { record: (mutation) => { recorded.push(mutation) }, flush: () => Promise.resolve() },
    })
    vfs.seedDirectory('/webot/staging/nested', { mode: 0o700 })
    vfs.seed('/webot/staging/nested/file', 'value', { mode: 0o600 })
    vfs.renameSync('/webot/staging', '/webot/published')

    expect(recorded.map(mutation => [mutation.kind, mutation.path])).toEqual([
      ['remove', '/webot/staging'],
      ['mkdir', '/webot/published'],
      ['mkdir', '/webot/published/nested'],
      ['write', '/webot/published/nested/file'],
    ])
    expect(recorded[3]).toMatchObject({ kind: 'write', mode: 0o600, entryChanged: true })
    expect(recorded[3]?.kind === 'write' && new TextDecoder().decode(recorded[3].bytes)).toBe('value')
  })
})

describe('directory rename', () => {
  it('rejects file, non-empty directory, and missing-parent destinations before mutation', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/source/nested/file', 'source')
    vfs.seed('/webot/file', 'destination')
    vfs.seed('/webot/non-empty/child', 'destination')
    const mutations: VfsMutation[] = []
    vfs.subscribe((mutation) => { mutations.push(mutation) })

    expect(() => { vfs.renameSync('/webot/source', '/webot/file') })
      .toThrow(expect.objectContaining({ code: 'ENOTDIR' }))
    expect(() => { vfs.renameSync('/webot/source', '/webot/non-empty') })
      .toThrow(expect.objectContaining({ code: 'ENOTEMPTY' }))
    expect(() => { vfs.renameSync('/webot/source', '/missing/destination') })
      .toThrow(expect.objectContaining({ code: 'ENOENT' }))

    expect(vfs.readFileSync('/webot/source/nested/file', 'utf8')).toBe('source')
    expect(vfs.readFileSync('/webot/file', 'utf8')).toBe('destination')
    expect(vfs.readFileSync('/webot/non-empty/child', 'utf8')).toBe('destination')
    expect(mutations).toEqual([])
  })

  it('replaces an empty directory with the source subtree', () => {
    const vfs = new MemoryVfs()
    vfs.seedDirectory('/webot/source/nested', { mode: 0o700 })
    vfs.seed('/webot/source/nested/file', 'source')
    vfs.seedDirectory('/webot/destination', { mode: 0o711 })

    vfs.renameSync('/webot/source', '/webot/destination')

    expect(vfs.existsSync('/webot/source')).toBe(false)
    expect(vfs.readFileSync('/webot/destination/nested/file', 'utf8')).toBe('source')
    expect((vfs.statSync('/webot/destination') as VfsStats).mode & 0o777).toBe(0o755)
    expect((vfs.statSync('/webot/destination/nested') as VfsStats).mode & 0o777).toBe(0o700)
  })
})

describe('hard links', () => {
  it('shares identity, bytes, and mode until one name is removed', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/session.jsonl', 'committed\n')
    vfs.linkSync('/webot/session.jsonl', '/webot/session-latest.jsonl')
    vfs.linkSync('/webot/session-latest.jsonl', '/webot/session-archive.jsonl')
    expect(identity(vfs, '/webot/session-latest.jsonl')).toBe(identity(vfs, '/webot/session.jsonl'))
    expect(linkCount(vfs, '/webot/session.jsonl')).toBe(3n)
    expect(vfs.readFileSync('/webot/session-latest.jsonl', 'utf8')).toBe('committed\n')
    const changedPaths: string[] = []
    vfs.subscribe((mutation) => { changedPaths.push(mutation.path) })
    vfs.appendFileSync('/webot/session.jsonl', 'appended\n')
    expect(changedPaths).toEqual([
      '/webot/session.jsonl',
      '/webot/session-latest.jsonl',
      '/webot/session-archive.jsonl',
    ])
    expect(vfs.readFileSync('/webot/session.jsonl', 'utf8')).toBe('committed\nappended\n')
    expect(vfs.readFileSync('/webot/session-latest.jsonl', 'utf8')).toBe('committed\nappended\n')
    vfs.chmodSync('/webot/session-latest.jsonl', 0o600)
    expect((vfs.statSync('/webot/session.jsonl') as VfsStats).mode & 0o777).toBe(0o600)
    vfs.unlinkSync('/webot/session-latest.jsonl')
    expect(linkCount(vfs, '/webot/session.jsonl')).toBe(2n)
    vfs.unlinkSync('/webot/session-archive.jsonl')
    expect(linkCount(vfs, '/webot/session.jsonl')).toBe(1n)
    expect(vfs.readFileSync('/webot/session.jsonl', 'utf8')).toBe('committed\nappended\n')
  })

  it('treats rename between names of the same node as a no-op', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/source', 'value')
    vfs.linkSync('/webot/source', '/webot/alias')
    const mutations: VfsMutation[] = []
    vfs.subscribe((mutation) => { mutations.push(mutation) })

    vfs.renameSync('/webot/source', '/webot/alias')

    expect(vfs.readFileSync('/webot/source', 'utf8')).toBe('value')
    expect(vfs.readFileSync('/webot/alias', 'utf8')).toBe('value')
    expect(linkCount(vfs, '/webot/source')).toBe(2n)
    expect(mutations).toEqual([])
  })

  it('retargets linked names through file replacement and directory moves', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/replacement', 'replacement')
    vfs.seed('/webot/target', 'old')
    vfs.linkSync('/webot/target', '/webot/target-alias')
    const replaced = vfs.openFileSync('/webot/target', 'r+')
    vfs.renameSync('/webot/replacement', '/webot/target')
    const mutations: VfsMutation[] = []
    vfs.subscribe((mutation) => { mutations.push(mutation) })

    replaced.write(0, new TextEncoder().encode('changed'))
    expect(mutations.map(mutation => mutation.path)).toEqual(['/webot/target-alias'])
    expect(vfs.readFileSync('/webot/target', 'utf8')).toBe('replacement')
    expect(vfs.readFileSync('/webot/target-alias', 'utf8')).toBe('changed')
    expect(linkCount(vfs, '/webot/target-alias')).toBe(1n)

    vfs.seed('/webot/tree/file', 'tree')
    vfs.linkSync('/webot/tree/file', '/webot/outside')
    const moved = vfs.openFileSync('/webot/tree/file', 'r+')
    vfs.renameSync('/webot/tree', '/webot/moved')
    mutations.length = 0
    moved.write(0, new TextEncoder().encode('moved'))
    expect(mutations.map(mutation => mutation.path)).toEqual(['/webot/outside', '/webot/moved/file'])
    expect(linkCount(vfs, '/webot/moved/file')).toBe(2n)

    vfs.rmSync('/webot/moved', { recursive: true })
    mutations.length = 0
    moved.write(0, new TextEncoder().encode('kept!'))
    expect(mutations.map(mutation => mutation.path)).toEqual(['/webot/outside'])
    expect(vfs.readFileSync('/webot/outside', 'utf8')).toBe('kept!')
    expect(linkCount(vfs, '/webot/outside')).toBe(1n)
  })

  it('rejects renaming a file over an existing directory', () => {
    const vfs = new MemoryVfs()
    vfs.seed('/webot/file', 'value')
    vfs.seedDirectory('/webot/directory')
    expect(() => { vfs.renameSync('/webot/file', '/webot/directory') }).toThrow(expect.objectContaining({ code: 'EISDIR' }))
    expect(vfs.readFileSync('/webot/file', 'utf8')).toBe('value')
    expect(vfs.statSync('/webot/directory').isDirectory()).toBe(true)
  })
})
