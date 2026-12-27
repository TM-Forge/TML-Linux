#!/usr/bin/env bash
# Owner: Time And Time Studio
# Date: 2026-10-09 +0700
#
# Packs the whole launcher (app + server + desktop files) into one
# self-contained folder you can copy to another machine:
#
#   ./pack.sh                       -> dist/tml-<version>/  (+ .tar.gz)
#
# Bundle layout (flat — the app binary sits next to run-tml.sh):
#   run-tml.sh  tma  content_shell.pak  ...   (shared TMA runtime)
#   src/  web/  APP_VERSION  TML.desktop  favicon.svg
#
# Requirements on the target machine: node, a Wayland session,
# and the usual Chromium runtime libs (GTK3 etc. — same as any Chromium).

set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
# shellcheck disable=SC1091
source "$ROOT/scripts/build-settings.sh"
REPO_ROOT="$(cd -- "$ROOT/../.." && pwd)"
[[ -d "$REPO_ROOT/App/TMA" ]] || REPO_ROOT="$ROOT"
TMFORGE_SCRIPTS="$ROOT/scripts"
[[ -f "$TMFORGE_SCRIPTS/tma_ui.sh" ]] || TMFORGE_SCRIPTS="$REPO_ROOT/App/TMA/scripts"
source "$TMFORGE_SCRIPTS/tma_ui.sh"
APP_OUTPUT_DIR="$(tmforge_app_output_dir "$ROOT")"
tma_ui_bootstrap 'TML PACK' "$REPO_ROOT" "$ROOT/pack.log" "$0" "$@"
tma_ui_begin 'TML PACK'
tma_plan_singleton "action-${BASHPID}-pack" 'TML PACK'
die() { printf 'error: %s\n' "$*" >&2; exit 1; }

source "$TMFORGE_SCRIPTS/tma_shared.sh"
tma_shared_ensure "$REPO_ROOT" >/dev/null || \
  die "shared TMA runtime is unavailable — publish a TMA-Linux release first"
APP_SRC="$(tma_shared_stage_dir "$REPO_ROOT")" || \
  die "shared TMA runtime is not built — publish a TMA-Linux release first"
[[ -x "$APP_SRC/tma" ]] || die "shared TMA binary is missing: $APP_SRC/tma"

command -v node >/dev/null || die "node is required to read the version"

VER="$APP_VERSION"
NAME="tml-$VER"
DIST="$APP_OUTPUT_DIR"
OUT="$DIST/$NAME"

printf 'Packing %s …\n' "$NAME"
rm -rf "$OUT"
mkdir -p "$OUT"

# --- app (Chromium shell, flat) --------------------------------------------
cp -a "$APP_SRC/." "$OUT/"
rm -f -- "$OUT/browser.svg" "$OUT/tmb.svg" "$OUT/tml.svg" "$OUT/tml"
rm -f "$OUT/content_shell.log"

# --- server + UI + metadata -------------------------------------------------
cp -a "$ROOT/src" "$OUT/src"
cp -a "$ROOT/web" "$OUT/web"
if [[ -d "$ROOT/bundled-instances" ]]; then cp -a "$ROOT/bundled-instances" "$OUT/bundled-instances"; fi
printf '%s\n' "$VER" > "$OUT/APP_VERSION"
cp "$ROOT/build-settings.conf" "$OUT/build-settings.conf"
cp "$ROOT/run-tml.sh"   "$OUT/run-tml.sh"
cp "$ROOT/TML.desktop"  "$OUT/TML.desktop"
cp "$ROOT/web/favicon.svg" "$OUT/favicon.svg"
cp "$TMFORGE_SCRIPTS/app-process.cjs" "$TMFORGE_SCRIPTS/managed_app_lifecycle.sh" "$OUT/"

chmod +x "$OUT/run-tml.sh" "$OUT/tma"

cp "$ROOT/install.sh" "$OUT/install.sh"
chmod +x "$OUT/install.sh"
SETUP_TEMPLATE="$("$ROOT/scripts/fetch_tmr_setup.sh")"
node "$ROOT/scripts/build-bundle-setup.cjs" --template "$SETUP_TEMPLATE" --out "$OUT/setup" \
  --name TML --title TML --version "$VER" --app-id tml --launcher run-tml.sh \
  --desktop-file TML.desktop --icon-file favicon.svg --icon-rgba "$ROOT/packaging/setup-icon.rgba"
chmod +x "$OUT/setup"
[[ -x "$OUT/setup" ]] || die "bundle setup binary is missing"
node "$TMFORGE_SCRIPTS/prepare_app_bundle.cjs" "$OUT" tml "$VER"
command -v desktop-file-validate >/dev/null && desktop-file-validate "$OUT/TML.desktop"

# --- tarball for moving -----------------------------------------------------
tar -C "$DIST" -czf "$DIST/$NAME.tar.gz" "$NAME"

printf '\n  folder    %s  (%s)\n' "$OUT"   "$(du -sh --apparent-size "$OUT" | cut -f1)"
printf '  tarball   %s  (%s)\n' "$DIST/$NAME.tar.gz" "$(du -sh "$DIST/$NAME.tar.gz" | cut -f1)"
printf '\nOn the other machine:\n'
printf '  1. untar, then run:      ./run-tml.sh\n'
printf '  2. run ./install.sh to install ~/TM-Forge/TML and its desktop entry\n'
