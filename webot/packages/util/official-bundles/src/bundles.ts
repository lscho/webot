/** The bundle package names the webot installation selects, offers, installs on demand, or retires. */

/** Installation-owned defaults used when a shipped profile is first opened. */
export interface ProfileTemplate {
  /** Ordered bundle layer list. */
  bundles: readonly string[]
}

/** The shipped profile templates auto-initialized on first use, by name. */
export const PROFILE_TEMPLATES: Record<string, ProfileTemplate> = {
  acp: {
    bundles: ['@webot/base', '@webot/acp-app'],
  },
  web: {
    bundles: ['@webot/base', '@webot/web-app'],
  },
  headless: {
    bundles: ['@webot/base', '@webot/headless'],
  },
  sdk: {
    bundles: ['@webot/base', '@webot/sdk-app'],
  },
  'sdk-minimal': {
    bundles: ['@webot/sdk-minimal'],
  },
}

/**
 * Installation-owned bundle tuples that an earlier release wrote into a shipped profile; app-boot replaces an exact
 * match with the {@link PROFILE_TEMPLATES} entry of the same name and leaves every other list untouched.
 */
export const INSTALLATION_OWNED_PROFILE_TUPLES: Readonly<Record<string, readonly string[]>> = {
  headless: ['@webot/base', '@webot/web-app', '@webot/headless'],
}

/** Bundles an earlier release shipped and the installation no longer carries; app-boot removes them from profiles. */
export const RETIRED_BUNDLES: ReadonlySet<string> = new Set([
  // The Web composition mounts Schedule itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.0-rc.2/schedule-bundle-retired/guide.md)).
  '@webot/experimental-schedule-bundle',
  '@webot/experimental-agent-team-profile',
  // The Web composition mounts personalized recommendations itself
  // ([upgrade guide](../../../../docs/upgrade-guide/v0.2.2-rc.5/personalized-recommendations-bundle-retired/guide.md)).
  '@webot/personalized-recommendations',
])

/** The bundle list a `webot plugin` init uses for a name with no shipped template. */
export const DEFAULT_PROFILE_BUNDLES: readonly string[] = ['@webot/base']

/**
 * The bundles the webot installation ships for a person to switch on: each a
 * runtime dependency of the installation that declares `webot.bundle.patch`,
 * an `icon`, and `./locale/*.json` display metadata, selected by no shipped
 * template, and offered switched off by the plugin manager when listed
 * ([rationale](../../../../.agents/notes/implemented/process/2026-09-15-shipped-optional-bundles.md),
 * [admission](../../../../.agents/notes/implemented/architecture/2026-09-21-experimental-capabilities-as-optional-bundles.md)).
 */
export const OPTIONAL_BUNDLES: readonly string[] = [
  '@webot/cua-bundle',
  '@webot/cua-mcp',
  '@webot/timeline',
  '@webot/experimental-session-search',
  '@webot/experimental-ralph-bundle',
  '@webot/experimental-terminal-bundle',
  '@webot/experimental-badge-skill-bundle',
  '@webot/experimental-session-titles-bundle',
  '@webot/experimental-voice-input-bundle',
  '@webot/experimental-cot-translation-bundle',
  '@webot/experimental-auto-review',
  '@webot/experimental-inspector-profile',
  '@webot/experimental-liveshare',
  '@webot/experimental-plugin-market-bundle',
  '@webot/experimental-tool-worktree',
  '@webot/experimental-forge-bundle',
  '@webot/deepseek-chat-import',
]

/** Public Webot release members available through the ordinary on-demand bundle installer. */
export const ON_DEMAND_BUNDLES: readonly string[] = [
  '@webot/subagent-claude-code',
  '@webot/subagent-codex',
]
