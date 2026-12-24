#!/usr/bin/env bash
# Builds SpotiDrome and installs it for the current user (no sudo needed).
# Run it from anywhere: it always uses the folder it is saved in.
set -euo pipefail

cd "$(dirname "$(readlink -f "${BASH_SOURCE[0]}")")"

fail() { echo "ERROR: $*" >&2; exit 1; }

BIN="$HOME/.local/bin/spotidrome"
ICON="$HOME/.local/share/icons/hicolor/128x128/apps/spotidrome.png"
DESKTOP="$HOME/.local/share/applications/spotidrome.desktop"

[ "$(id -u)" -ne 0 ] || fail "Don't run this with sudo."
[ -f package.json ] && [ -d src-tauri ] || fail "Put this script in the main spotidrome folder."
command -v npm >/dev/null || fail "npm is missing. Run: sudo pacman -Syu --needed nodejs npm"
cargo --version >/dev/null 2>&1 || fail "Rust isn't ready. Run: sudo pacman -Syu --needed rustup && rustup default stable"

echo "==> Installing npm packages"
npm install

echo "==> Building SpotiDrome (this can take several minutes)"
npm run tauri -- build --no-bundle

echo "==> Installing app, icon and menu entry"
install -Dm755 src-tauri/target/release/spotidrome "$BIN"
install -Dm644 src-tauri/icons/128x128.png "$ICON"
mkdir -p "$(dirname "$DESKTOP")"
cat > "$DESKTOP" <<EOF
[Desktop Entry]
Type=Application
Name=SpotiDrome
Comment=Navidrome music player
Exec=$BIN
Icon=$ICON
Terminal=false
Categories=AudioVideo;Audio;Player;
StartupWMClass=spotidrome
EOF

echo "==> Done. If SpotiDrome is open, close and reopen it to get the new version."
