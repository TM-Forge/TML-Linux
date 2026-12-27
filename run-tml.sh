#!/usr/bin/env bash
# Owner: Time And Time Studio
# Date: 2026-10-09 10:33 +0700
#
# Runs the TML server and the TML desktop app together.
# Bundle layout only: this script sits next to the `tml` binary (dist/).
#
#   ./run-tml.sh                 start server + app (server first, waits for health)
#
# The window is opened by the shared TMA runtime with the required
# --app-id, --size and --open-url options.
#
# Closing the app window stops the server, including a server this launcher
# found already running.
#
# Environment (passed through to the server):
#   TML_PORT, TML_LOG_LEVEL, TML_MSA_CLIENT_ID

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
APP="$ROOT/tma"

die() { printf 'error: %s\n' "$*" >&2; exit 1; }
log() { printf '==> %s\n' "$*"; }

command -v node >/dev/null 2>&1 || die "node is not installed — install Node.js 18.17 or newer first"
[[ -x "$APP" ]] || die "shared TMA runtime not found (expected $ROOT/tma); run pack.sh first"
[[ -n "${WAYLAND_DISPLAY:-}" ]] || die "WAYLAND_DISPLAY is not set; the TML app needs a Wayland session"
APP_ID=tml
LIFECYCLE="$ROOT/managed_app_lifecycle.sh"
[[ -f "$LIFECYCLE" ]] || LIFECYCLE="$ROOT/scripts/managed_app_lifecycle.sh"
[[ -f "$LIFECYCLE" ]] || LIFECYCLE="$ROOT/../TMA/scripts/managed_app_lifecycle.sh"
[[ -f "$LIFECYCLE" ]] || die "managed app lifecycle helper is missing"
source "$LIFECYCLE"
SYSTEMD_HELPER="$ROOT/app_server_systemd.sh"
[[ -f "$SYSTEMD_HELPER" ]] || SYSTEMD_HELPER="$ROOT/scripts/app_server_systemd.sh"
[[ -f "$SYSTEMD_HELPER" ]] || SYSTEMD_HELPER="$ROOT/../TMA/scripts/app_server_systemd.sh"
[[ -f "$SYSTEMD_HELPER" ]] || die "app server systemd helper is missing"
source "$SYSTEMD_HELPER"
tmforge_managed_begin "$APP_ID"

PORT="${TML_PORT:-8653}"
BASE="http://127.0.0.1:$PORT"
health() { node -e 'fetch(process.argv[1],{signal:AbortSignal.timeout(1000)}).then(r=>process.exit(r.ok?0:1),()=>process.exit(1))' "$BASE/api/health"; }
systemd_status=0
tmforge_ensure_systemd_server tml "$BASE/api/health" || systemd_status=$?
((systemd_status == 1)) && die "TML server unit exists but did not become ready"
# --- server -------------------------------------------------------------------
NODE_PID=""
if health; then
  printf 'TML server already running on %s — reusing it.\n' "$BASE"
else
  printf 'Starting the TML server on %s ...\n' "$BASE"
  node "$ROOT/src/index.js" 9>&- &
  NODE_PID=$!
  for _ in $(seq 1 150); do
    if health; then break; fi
    if ! kill -0 "$NODE_PID" 2>/dev/null; then
      die "the TML server exited early (see its output above)"
    fi
    sleep 0.1
  done
  health || die "the TML server did not answer on $BASE"
fi

# --- app + cleanup ------------------------------------------------------------
exec "$APP" --app-id TML --size 1280x720 --open-url "$BASE/" 9>&-
# The shared lifecycle exit hook stops the matching server and app processes.
