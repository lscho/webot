/** The package names the plugin manager protects, hides, orders, or marks experimental. */

/**
 * Plugin packages the plugin manager refuses to disable or remove, because management itself needs them; a bundle that
 * contains one is read-only as well. Removing a name drops only this `management-required` refusal; the manager's own
 * entry, installation-carried bundles, and unaddressable rows stay protected by their own rules.
 */
export const PROTECTED_PLUGINS: ReadonlySet<string> = new Set([
  '@webot/plugin-manager', '@webot/cordis-plugin-loader',
  '@webot/cordis-plugin-include', '@webot/api-gateway',
  '@webot/host-webserver', '@webot/client-modules',
  '@webot/client-ui-plugin-manager',
  '@webot/host-plugin-inventory', '@webot/typert-registry',
  '@webot/api-remotes', '@webot/api-remote-access',
  '@webot/cordis-plugin-timer', '@webot/client-connection',
  '@webot/host-frontend-static', '@webot/tools',
  '@webot/hmr',
])

/**
 * Built-in profile bundles, the standalone worktree tool, and the Computer Use MCP profile
 * bundle, which have no plugin manager page.
 * Their Host availability and activation stay intact.
 */
export const HIDDEN_BUNDLES: ReadonlySet<string> = new Set([
  '@webot/base',
  '@webot/web-app',
  '@webot/headless',
  '@webot/sdk-app',
  '@webot/acp-app',
  '@webot/sdk-minimal',
  '@webot/experimental-tool-worktree',
  '@webot/cua-mcp',
])

/**
 * The optional bundles the plugin manager's main and More lists rank first, in this order. {@link MORE_BUNDLES}, not
 * this list, decides whether a bundle appears on the main list.
 */
export const EXTENSION_BUNDLES: readonly string[] = [
  '@webot/experimental-voice-input-bundle',
  '@webot/experimental-plugin-market-bundle',
  '@webot/experimental-auto-review',
]

/**
 * The optional bundles the plugin manager's main list leaves out until the profile enables them; its More list,
 * which includes every eligible bundle, ranks them last in this order.
 */
export const MORE_BUNDLES: readonly string[] = [
  '@webot/experimental-inspector-profile',
  '@webot/cua-bundle',
  '@webot/timeline',
  '@webot/experimental-terminal-bundle',
  '@webot/experimental-cot-translation-bundle',
  '@webot/experimental-session-search',
  '@webot/experimental-session-titles-bundle',
  '@webot/experimental-badge-skill-bundle',
  '@webot/experimental-ralph-bundle',
  '@webot/deepseek-chat-import',
  '@webot/subagent-codex',
  '@webot/subagent-claude-code',
]

/** Official bundles the plugin manager marks with the Experimental badge. */
export const EXPERIMENTAL_BUNDLES: ReadonlySet<string> = new Set([
  '@webot/cua-bundle',
  '@webot/cua-mcp',
  '@webot/timeline',
  '@webot/experimental-terminal-bundle',
  '@webot/experimental-voice-input-bundle',
  '@webot/experimental-auto-review',
  '@webot/experimental-inspector-profile',
  '@webot/experimental-forge-bundle',
  '@webot/experimental-tool-worktree',
  '@webot/experimental-cot-translation-bundle',
  '@webot/experimental-session-search',
  '@webot/experimental-session-titles-bundle',
  '@webot/experimental-badge-skill-bundle',
  '@webot/experimental-ralph-bundle',
  '@webot/experimental-plugin-market-bundle',
  '@webot/experimental-liveshare',
  '@webot/deepseek-chat-import',
])
