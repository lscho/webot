# Webot

Webot is a macOS WeChat agent built on a locked, rebranded fork of DeepSeek Harness. It reads WeChat through
window screenshots and local Vision OCR, controls the app through the macOS Computer Use helper, and turns
natural-language flows into saved task definitions. It does not decrypt WeChat databases.

The harness checkout under `webot/` uses the `@webot/*` package scope and the `webot` CLI. Upstream provenance
and the locked revision are recorded in `UPSTREAM.md`.

## Layout

- `webot/` — locked harness checkout (rebased from DeepSeek Harness `dsh-v0.2.3-alpha.2`); see `UPSTREAM.md`.
- `webot/scratch-webot/src/plugin.ts` — the Webot plugin: WeChat tools, send approval, raw-CUA guard.
- `webot/scratch-webot/src/tasks.ts` — saved task definitions under `~/.webot/tasks.json` (mode 0600).
- `~/.webot/skills/wechat-task/SKILL.md` — operating skill loaded by the Webot skill filesystem.
- `native/ocr/` and `bin/webot-ocr` — local Vision OCR CLI (no TCC permission).
- `helper/Webot Computer Use Dev.app` — the macOS helper, built from the locked source and re-signed with the
  local Apple Development identity.
- `~/.webot/` — Webot's dedicated harness home. It is `WEBOT_HOME` (sessions, settings, storages, profiles)
  and also holds `WEBOT_AGENTS_HOME` (`agents/`, Webot's own agent skills/instructions), the user skill root
  (`skills/`), and the task store (`tasks.json`). Nothing here is shared with `~/.dsh` or `~/.agents`.
  `.webot/.env` supplies `MAGPIE_GATEWAY_KEY`; `.webot/profiles/web/cordis.patch.yml` points the model provider
  at the local Magpie gateway and selects the default model.

## Run

```sh
./run.sh --no-open
```

`run.sh` exports:

```sh
export WEBOT_HOME="$HOME/.webot"
export WEBOT_AGENTS_HOME="$HOME/.webot/agents"
export WEBOT_TASKS="$HOME/.webot/tasks.json"
```

then runs the equivalent of:

```sh
cd webot
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
pnpm webot --patch scratch-webot/cordis.patch.yml --patch scratch-webot/cua.patch.yml \
  --profile web --no-open --port 47321
```

Open the printed `http://127.0.0.1:47321/?token=...` URL. The default port is `47321`; override it with
`WEBOT_PORT=... ./run.sh` or an explicit `--port`. `run.sh` keeps agent configuration inside `~/.webot/agents`
instead of the shared `~/.agents` root.

## Removed upstream product surfaces

`webot/scratch-webot/cordis.patch.yml` disables two upstream features for this profile:

- Personalized recommendations: the recommendation card below an answer, both recommendation kinds that feed
  it, and its General Settings switch.
- Session-log upload with official DeepSeek API requests, and its General Settings switch. Session content
  stays on this machine.

## One-time macOS permissions

The helper needs Accessibility and Screen Recording. Grant them to `Webot Computer Use Dev.app`, not to the
terminal or Node process. In the Webot session, ask the agent to run `webot_permissions` with
`action=request` and the needed `permission`, or use System Settings > Privacy & Security. macOS 27 may show
Accessibility as 设备控制和数据访问. Quit and reopen WeChat or the helper if macOS asks after a grant.

The helper is signed with the local `Apple Development` identity. Rebuilds must use the same identity;
ad-hoc rebuilds change the cdhash and invalidate the TCC grant.

## Tools

- Read: `wechat_windows`, `wechat_read`, `webot_ocr_file`, `wechat_status`, `webot_permissions`.
- Control: `wechat_click_text`, `wechat_type` (draft only), `wechat_scroll`.
- Send: `wechat_send` asks the user to approve the exact chat title and message text, then sends.
- Tasks: `webot_task_save`, `webot_task_list`, `webot_task_get`, `webot_task_delete`.

Raw `cua` input methods and `cua_run_code` are blocked for model-initiated calls. Webot's own tools dispatch
CUA under an internal scope, so observation and confirmed sending still use the same helper. Sending
controls cannot be clicked through `wechat_click_text`; text sends must use `wechat_send`.

## Known limitations

- The Web UI permission page and the first application-consent card require a human. Headless runs can call
  read-only capabilities but cannot approve application access or sends.
- The menu-bar status indicator with a pause/kill switch is not implemented yet.
- The profile currently skips the third-party `@deeptrial/dsh-bash-rtk` plugin because its declared package
  versions do not match the locked baseline; the permission preset and bash tool wait for `ctx.shell`.
- The pnpm store needed a local index entry for the SheetJS `xlsx@0.20.3` tarball because
  `cdn.sheetjs.com` is unreachable from this network. The tarball's lockfile integrity was verified before
  injection.
