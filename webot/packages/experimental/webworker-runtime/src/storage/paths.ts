/**
 * Virtual root of the worker host's in-memory filesystem. Kept
 * in one module so the process shim, the path/os shims, and the VFS image
 * collector cannot drift apart.
 */

/** Virtual filesystem root; `process.cwd()` and every absolute path start here. */
export const WEBOT_ROOT = '/webot'

/** `$WEBOT_HOME`: durable-state directory inside the image. */
export const WEBOT_HOME = `${WEBOT_ROOT}/home`

/** Flat, symlink-free package tree resolved by the worker module loader. */
export const WEBOT_NODE_MODULES = `${WEBOT_ROOT}/node_modules`

/** Image configuration directory: the VFS manifest and the shipped agent presets. */
export const WEBOT_CONFIG = `${WEBOT_ROOT}/config`

/** Default (empty) workspace directory. */
export const WEBOT_WORKSPACE = `${WEBOT_ROOT}/workspace`

/** Temporary directory reported by `os.tmpdir()`. */
export const WEBOT_TMP = `${WEBOT_ROOT}/tmp`
