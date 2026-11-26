import { mkdir, mkdtemp, realpath, rm, symlink, writeFile } from 'node:fs/promises'
import { homedir, tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  AGENTS_HOME_DIR_NAME,
  DEFAULT_AGENTS_HOME_DISPLAY,
  DEFAULT_WEBOT_HOME_DISPLAY,
  WEBOT_HOME_DIR_NAME,
  agentsHomeDisplay,
  canonicalizeWatchPath,
  defaultAgentsHome,
  defaultWebotHome,
  webotCachePath,
  webotHomeDisplay,
  webotHomePath,
  webotPath,
  expandHomePath,
  resolveAgentsHome,
  resolveWebotHome,
} from '@webot/home-paths'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('webot path helpers', () => {
  it('owns the shared default Webot home directory name', () => {
    expect(WEBOT_HOME_DIR_NAME).toBe('.webot')
    expect(DEFAULT_WEBOT_HOME_DISPLAY).toBe('~/.webot')
    expect(defaultWebotHome()).toBe(join(homedir(), '.webot'))
  })

  it('expands tilde paths without changing non-tilde paths', () => {
    expect(expandHomePath('~')).toBe(homedir())
    expect(expandHomePath('~/.webot')).toBe(join(homedir(), '.webot'))
    expect(expandHomePath('~\\.webot')).toBe(join(homedir(), '.webot'))
    expect(expandHomePath('/tmp/.webot')).toBe('/tmp/.webot')
    expect(expandHomePath('~other/.webot')).toBe('~other/.webot')
  })

  it('resolves explicit path before WEBOT_HOME and the default', () => {
    const envHome = join(homedir(), 'env-webot')

    expect(resolveWebotHome('/tmp/explicit-webot', { WEBOT_HOME: '~/env-webot' })).toBe(resolve('/tmp/explicit-webot'))
    expect(resolveWebotHome(undefined, { WEBOT_HOME: '~/env-webot' })).toBe(envHome)
    expect(resolveWebotHome(undefined, {})).toBe(defaultWebotHome())
  })

  it('treats an empty or whitespace-only WEBOT_HOME as unset', () => {
    expect(resolveWebotHome(undefined, { WEBOT_HOME: '' })).toBe(defaultWebotHome())
    expect(resolveWebotHome(undefined, { WEBOT_HOME: '   ' })).toBe(defaultWebotHome())
  })

  it('joins child segments onto the resolved WEBOT_HOME', () => {
    vi.stubEnv('WEBOT_HOME', '~/env-webot')
    expect(webotHomePath()).toBe(join(homedir(), 'env-webot'))
    expect(webotHomePath('storages', 'cache')).toBe(join(homedir(), 'env-webot', 'storages', 'cache'))
  })

  it('labels a resolved home by whether it is the default root', () => {
    expect(webotHomeDisplay(resolve(defaultWebotHome()))).toBe('~/.webot')
    expect(webotHomeDisplay('/some/other/root')).toBe('$WEBOT_HOME')
  })

  it('owns the shared default agents home directory name', () => {
    expect(AGENTS_HOME_DIR_NAME).toBe('.agents')
    expect(DEFAULT_AGENTS_HOME_DISPLAY).toBe('~/.agents')
    expect(defaultAgentsHome()).toBe(join(homedir(), '.agents'))
  })

  it('resolves an explicit agents home before WEBOT_AGENTS_HOME and the default', () => {
    const envHome = join(homedir(), 'env-agents')

    expect(resolveAgentsHome('/tmp/explicit-agents', { WEBOT_AGENTS_HOME: '~/env-agents' })).toBe(resolve('/tmp/explicit-agents'))
    expect(resolveAgentsHome(undefined, { WEBOT_AGENTS_HOME: '~/env-agents' })).toBe(envHome)
    expect(resolveAgentsHome(undefined, {})).toBe(defaultAgentsHome())
  })

  it('treats an empty or whitespace-only WEBOT_AGENTS_HOME as unset', () => {
    expect(resolveAgentsHome(undefined, { WEBOT_AGENTS_HOME: '' })).toBe(defaultAgentsHome())
    expect(resolveAgentsHome(undefined, { WEBOT_AGENTS_HOME: '   ' })).toBe(defaultAgentsHome())
  })

  it('labels a resolved agents home by whether it is the default root', () => {
    expect(agentsHomeDisplay(resolve(defaultAgentsHome()))).toBe('~/.agents')
    expect(agentsHomeDisplay('/some/other/root')).toBe('$WEBOT_AGENTS_HOME')
  })

  it.each([
    [undefined, join(homedir(), '.webot')],
    ['', join(homedir(), '.webot')],
    ['   ', join(homedir(), '.webot')],
    ['~/env-webot', join(homedir(), 'env-webot')],
    ['./relative-webot', resolve('./relative-webot')],
  ] as const)('resolves cache paths with WEBOT_HOME=%j', (home, expectedHome) => {
    vi.stubEnv('WEBOT_HOME', home)
    try {
      expect(webotCachePath()).toBe(join(expectedHome, 'cache'))
      expect(webotCachePath('models', 'index.json')).toBe(join(expectedHome, 'cache', 'models', 'index.json'))
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it('resolves configured cache homes before the environment', () => {
    vi.stubEnv('WEBOT_HOME', '~/env-webot')
    try {
      expect(webotCachePath({ webotHome: '~/explicit-webot' })).toBe(join(homedir(), 'explicit-webot', 'cache'))
      expect(webotCachePath({ webotHome: './explicit-webot' }, 'attachments', 'request-images'))
        .toBe(resolve('./explicit-webot/cache/attachments/request-images'))
      expect(webotCachePath({}, 'attachments')).toBe(join(homedir(), 'env-webot', 'cache', 'attachments'))
    } finally {
      vi.unstubAllEnvs()
    }
  })

  it.each([
    [undefined, join(homedir(), '.webot')],
    ['', join(homedir(), '.webot')],
    ['~/env-webot', join(homedir(), 'env-webot')],
    ['./relative-webot', resolve('./relative-webot')],
  ] as const)('resolves category paths with WEBOT_HOME=%j', (home, expectedHome) => {
    vi.stubEnv('WEBOT_HOME', home)
    for (const category of ['config', 'data', 'state', 'cache', 'backup'] as const) {
      expect(webotPath(category)).toBe(join(expectedHome, category))
      expect(webotPath(category, 'owner', 'file.json')).toBe(join(expectedHome, category, 'owner', 'file.json'))
    }
  })

  it('resolves a configured category home before the environment', () => {
    vi.stubEnv('WEBOT_HOME', '~/env-webot')
    expect(webotPath({ category: 'state', webotHome: '~/explicit-webot' }, 'logs')).toBe(join(homedir(), 'explicit-webot', 'state', 'logs'))
    expect(webotPath({ category: 'data', webotHome: undefined })).toBe(join(homedir(), 'env-webot', 'data'))
  })

  it('canonicalizes a watcher ancestor while preserving a missing suffix', async () => {
    const root = await mkdtemp(join(tmpdir(), 'webot-watch-path-'))
    const target = join(root, 'target')
    const alias = join(root, 'alias')
    try {
      await mkdir(target)
      await symlink(target, alias, process.platform === 'win32' ? 'junction' : 'dir')
      await expect(canonicalizeWatchPath(alias)).resolves.toBe(await realpath(target))
      await expect(canonicalizeWatchPath(join(alias, 'later', 'config.yml'))).resolves.toBe(
        join(await realpath(target), 'later', 'config.yml'),
      )
      const file = join(root, 'file')
      await writeFile(file, 'not a directory')
      await expect(canonicalizeWatchPath(join(file, 'child'))).rejects.toMatchObject({ code: 'ENOTDIR' })
    } finally {
      await rm(root, { recursive: true, force: true })
    }
  })
})
