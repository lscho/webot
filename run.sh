#!/bin/zsh
# Launch the Webot Web profile with the WeChat plugin and macOS Computer Use provider.
set -euo pipefail
WEBOT_ROOT="$(cd "$(dirname "$0")" && pwd)"
# Keep every Webot configuration file, session, skill, and profile inside
# ~/.webot instead of the harness defaults (~/.dsh and ~/.agents).
export WEBOT_HOME="$HOME/.webot"
export WEBOT_AGENTS_HOME="$HOME/.webot/agents"
export WEBOT_TASKS="$HOME/.webot/tasks.json"
cd "$WEBOT_ROOT/webot"
export PATH=/opt/homebrew/opt/node@24/bin:$PATH
# Deliberately uncommon loopback port; override with WEBOT_PORT or an explicit --port.
WEBOT_PORT="${WEBOT_PORT:-47321}"
case " $* " in
  *" --port "*|*" --port="*) ;;
  *) set -- "$@" --port "$WEBOT_PORT" ;;
esac
exec pnpm webot --patch scratch-webot/cordis.patch.yml --patch scratch-webot/cua.patch.yml \
  --profile web "$@"
