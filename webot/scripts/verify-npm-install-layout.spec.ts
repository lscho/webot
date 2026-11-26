import { describe, expect, it } from 'vitest'
import type { NpmPackageLock, RegistryIndex } from './benchmark-npm-resolution.ts'
import {
  assertDualWebotInstallLayout,
  assertResolutionWorkBudget,
  buildDualWebotRegistry,
  MAX_RESOLUTION_WORK_UNITS,
} from './verify-npm-install-layout.ts'

function validLayout(): NpmPackageLock {
  return {
    lockfileVersion: 3,
    packages: {
      '': { dependencies: { '@webot/cli': '0.2.0', 'webot-previous': 'npm:@webot/cli@0.1.0' } },
      'node_modules/@webot/cordis': { version: '4.0.1' },
      'node_modules/@webot/cli': {
        version: '0.2.0',
        dependencies: { '@webot/child': '^0.2.0' },
        peerDependencies: { '@webot/cordis': '^4.0.1' },
      },
      'node_modules/@webot/child': {
        version: '0.2.0',
        dependencies: { '@webot/leaf': '^0.2.0' },
      },
      'node_modules/@webot/leaf': { version: '0.2.0' },
      'node_modules/webot-previous': {
        name: '@webot/cli',
        version: '0.1.0',
        dependencies: { '@webot/child': '^0.1.0' },
        peerDependencies: { '@webot/cordis': '^4.0.1' },
      },
      'node_modules/webot-previous/node_modules/@webot/child': {
        version: '0.1.0',
        dependencies: { '@webot/leaf': '^0.1.0' },
      },
      'node_modules/webot-previous/node_modules/@webot/leaf': { version: '0.1.0' },
    },
  }
}

describe('npm install layout verifier', () => {
  it('creates two incompatible versions of every Webot package', () => {
    const index: RegistryIndex = new Map([
      ['@webot/cli', new Map([['0.1.1-rc.2', {
        name: '@webot/cli',
        version: '0.1.1-rc.2',
        dependencies: { '@webot/child': '^0.1.1-rc.2' },
        peerDependencies: { '@webot/cordis': '^4.0.1' },
      }]])],
      ['@webot/child', new Map([['0.1.1-rc.2', {
        name: '@webot/child',
        version: '0.1.1-rc.2',
      }]])],
      ['@webot/cordis', new Map([['4.0.1', {
        name: '@webot/cordis',
        version: '4.0.1',
      }]])],
    ])

    const dual = buildDualWebotRegistry(index, '0.1.1-rc.2')

    expect([...dual.get('@webot/cli')?.keys() ?? []]).toEqual(['0.1.0', '0.2.0'])
    expect(dual.get('@webot/cli')?.get('0.1.0')).toMatchObject({
      version: '0.1.0',
      dependencies: { '@webot/child': '^0.1.0' },
      peerDependencies: { '@webot/cordis': '^4.0.1' },
    })
    expect(dual.get('@webot/cli')?.get('0.2.0')).toMatchObject({
      version: '0.2.0',
      dependencies: { '@webot/child': '^0.2.0' },
    })
    expect(dual.get('@webot/cordis')).toBe(index.get('@webot/cordis'))
  })

  it('accepts isolated Webot releases with one shared Cordis installation', () => {
    expect(assertDualWebotInstallLayout(validLayout())).toEqual({
      webotPackagesPerVersion: 3,
      checkedWebotEdges: 4,
    })
  })

  it.each([
    ['react', 'node_modules/react'],
    ['react-dom', 'node_modules/react-dom'],
    ['react', 'node_modules/webot-previous/node_modules/react'],
    ['react-dom', 'node_modules/webot-previous/node_modules/react-dom'],
  ])('rejects browser runtime %s installed at %s in the Webot-only consumer', (name, path) => {
    const layout = validLayout()
    const packages = { ...layout.packages, [path]: { version: '18.3.1' } }
    expect(() => assertDualWebotInstallLayout({ ...layout, packages })).toThrow(
      `${path}: ${name} is a browser build input`,
    )
  })

  it('rejects an internal edge that crosses release versions', () => {
    const layout = validLayout()
    const packages = { ...layout.packages }
    Reflect.deleteProperty(packages, 'node_modules/webot-previous/node_modules/@webot/leaf')

    expect(() => assertDualWebotInstallLayout({ ...layout, packages })).toThrow(
      'node_modules/webot-previous/node_modules/@webot/child: dependencies '
      + '@webot/leaf resolves to node_modules/@webot/leaf@0.2.0, expected 0.1.0',
    )
  })

  it('rejects a second Cordis installation', () => {
    const layout = validLayout()
    const packages = {
      ...layout.packages,
      'node_modules/webot-previous/node_modules/@webot/cordis': { version: '4.0.1' },
    }

    expect(() => assertDualWebotInstallLayout({ ...layout, packages })).toThrow(
      'expected one shared @webot/cordis',
    )
  })
})

describe('resolution work budget', () => {
  it.each([
    [277, 2524, 699_148],
    [316, 2780, 878_480],
    [316, 2786, 880_376],
    [317, 2786, 883_162],
    [320, 2836, 907_520],
  ])('accepts the measured dual-release graph with %i packages and %i edges', (packages, edges, units) => {
    expect(assertResolutionWorkBudget({ webotPackagesPerVersion: packages, checkedWebotEdges: edges }))
      .toBe(units)
  })

  it('accepts a graph exactly at the budget and rejects one internal edge above it', () => {
    const packages = 320
    const edgesAtBudget = Math.floor(MAX_RESOLUTION_WORK_UNITS / packages)

    expect(packages * edgesAtBudget).toBe(MAX_RESOLUTION_WORK_UNITS)
    expect(assertResolutionWorkBudget({ webotPackagesPerVersion: packages, checkedWebotEdges: edgesAtBudget }))
      .toBe(MAX_RESOLUTION_WORK_UNITS)
    expect(() => assertResolutionWorkBudget({
      webotPackagesPerVersion: packages,
      checkedWebotEdges: edgesAtBudget + 1,
    })).toThrow(`= ${String(MAX_RESOLUTION_WORK_UNITS + packages)} unit(s), budget ${String(MAX_RESOLUTION_WORK_UNITS)} unit(s)`)
  })

  it('accepts the headroom and rejects a runaway graph with its own measured counts', () => {
    expect(assertResolutionWorkBudget({ webotPackagesPerVersion: 350, checkedWebotEdges: 3200 }))
      .toBe(1_120_000)
    expect(() => assertResolutionWorkBudget({ webotPackagesPerVersion: 400, checkedWebotEdges: 3000 }))
      .toThrow(`400 package(s) per release x 3000 internal edge(s) = 1200000 unit(s), budget ${String(MAX_RESOLUTION_WORK_UNITS)} unit(s)`)
  })
})
