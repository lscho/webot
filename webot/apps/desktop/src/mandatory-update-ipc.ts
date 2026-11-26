/** Dependency-free IPC names shared with the sandboxed mandatory-update preload. */
export const MANDATORY_IPC = {
  status: 'webot-desktop:mandatory-status', state: 'webot-desktop:mandatory-state', action: 'webot-desktop:mandatory-action',
} as const
