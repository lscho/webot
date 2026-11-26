---
kind: upgrade-guide
description: "The `agent-instructions` row no longer accepts `webotHome`; instruction loading always resolves the harness home from `$WEBOT_HOME` or `~/.webot`."
---

# Instruction loading resolves one harness home

English | [中文](guide.zh.md)

## Change

`@webot/agent-instructions` removed its `webotHome` config field. The plugin resolves the harness home through `resolveWebotHome()` from `@webot/home-paths`, like every other harness consumer: the home is `$WEBOT_HOME` when it is set and non-blank, otherwise `~/.webot`, with tilde expansion.

A `cordis.yml`, profile patch, or `--patch` overlay that still sets `webotHome` on the `agent-instructions` row has no effect: the row keeps the stray key and the plugin ignores it, so instruction loading follows the process home. Other providers, such as `webot-skill-filesystem` and `webot-shell-env`, keep their own home fields; this removal covers the instruction loader only.

## Migration

1. Delete `webotHome` from the `agent-instructions` row in `cordis.yml`, `$WEBOT_HOME/cordis.patch.yml`, `$WEBOT_HOME/profiles/<profile>/cordis.patch.yml`, and any `--patch` overlay.
2. Where the override pointed at a non-default home, export `WEBOT_HOME` for the process instead, so every harness consumer reads that home.
3. Confirm with `webot --profile <profile> --dump-config` that the `agent-instructions` row lists only its remaining fields, and that a new session's first request shows `Instructions from: $WEBOT_HOME/AGENTS.md` (or `~/.webot/AGENTS.md`) when that file exists.
