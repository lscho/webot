# Webot upstream baseline

Webot vendors DeepSeek Harness as a locked application base.

- Repository: `https://github.com/deepseek-ai/deepseek-harness`
- Baseline tag: `dsh-v0.2.3-alpha.2`
- Baseline commit: `4b399c39a6d1479cd84ca591b4d7c88e24d38a96`
- Baseline date: 2026-11-22
- License: MIT (see `webot/LICENSE`)

## Version policy

- Do not merge upstream branches.
- Take security-only cherry-picks for Electron, Chromium, Node, and critical dependencies on a quarterly review.
- Record every cherry-pick here with its upstream commit and reason.
- Keep Webot changes in `webot/scratch-webot` and the rebrand overlay where possible; patch upstream files only when the plugin surface cannot express the change.

## Toolchain

- Node `24.22.3` at `/opt/homebrew/opt/node@24/bin` (the repository requires `^24.22.3 || >=26.13.1`).
- pnpm `11.28.5`.
- Swift from Apple Command Line Tools for the OCR helper and the Webot Computer Use helper.

## Runtime pieces

- `bin/webot-ocr`: local Vision OCR CLI built from `native/ocr/main.swift`; no TCC permission required.
- `Webot Computer Use Dev.app`: the source-built macOS helper. It owns Accessibility and Screen Recording;
  Webot does not add another permission-bearing helper.
  - Built from `webot/packages/experimental/cua-macos/native` with
    `xcrun python3 build_app.py --variant dev`, then copied to `helper/`.
  - Re-signed with the local identity
    `Apple Development: li shuaichao (9QYWKUKYT9)` so TCC binds to a certificate-based designated
    requirement instead of the per-build ad-hoc cdhash. Rebuilds must re-sign with the same identity.
  - `scratch-webot/cua.patch.yml` points `helperPath` at this app.

## Dependency notes

- `packages/client/ui-sidebar-files` depends on `xlsx@https://cdn.sheetjs.com/xlsx-0.20.3/xlsx-0.20.3.tgz`.
  The CDN is unreachable from this network. The original tarball was retrieved from the Wayback Machine
  capture `20241220081900`, verified against the lockfile sha512
  `oLDq3jw7AcLqKWH2AhCpVTZl8mf6X2YReP+Neh0SJUzV/BdZYjth94tG5toiMB1PPrYtxOCfaoUCkvtuH+3AJA==`,
  and registered in the pnpm store under the tarball URL key. Reinstalling on another machine needs the same
  tarball or a network path to the CDN.

## Local modifications outside `scratch-webot`

These upstream files are edited because the plugin surface cannot express the change. Re-apply them if the
baseline is ever re-vendored.

- `webot/packages/client/ui-settings-models`: the versioned preview-notice onboarding step was removed together
  with its component, store, acknowledgement constants, locales, tests, and README copy. The official-DeepSeek
  credential step remains registered under `settings.onboarding`.
- `webot/packages/client/ui-conversation`: the `预览版` / `Preview` badge beside the blank-session hero
  headline was removed with its copy, CSS, and the skeleton assertion.
- The upstream browser e2e scenarios under `webot/apps/web/tests` and the replay fixtures under
  `webot/snapshots/` that
  drive the welcome-notice step are not maintained in this fork; they still assume the removed step.
- `run.sh` sets `WEBOT_HOME=$HOME/.webot` and `WEBOT_AGENTS_HOME=$HOME/.webot/agents` (plus
  `WEBOT_TASKS=$HOME/.webot/tasks.json`), so Webot's configuration never mixes with `~/.dsh` or
  `~/.agents`.
- The rebrand keeps upstream `dsh-` spelling in identifiers that committed Session generations or finalized
  persistence records fingerprint: the `dsh-persistence-schema-vN` and
  `dsh-persistence-finalization-record-v1` hash domains, and the durable event/plugin kind
  `dsh-session-title-llm`. Renaming any of them invalidates released schemas or existing Session logs; a
  future Session-format version may migrate the kind.
- `webot/scratch-webot/cordis.patch.yml` disables the upstream personalized-recommendation entries
  (`action-cards`, `creation-recommendations`, `plugin-recommendations`, and their client halves) and the
  official-model session-log upload entries (`session-log-deepseek`, `ui-settings-session-log`). No upstream
  source is edited for these removals.

## Cherry-picks

None.
