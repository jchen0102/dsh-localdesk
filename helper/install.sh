#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
DEST="$HOME/Library/Application Support/dsh-localdesk"
BIN="$DEST/LocalDeskIsland"
PLIST="$HOME/Library/LaunchAgents/com.dsh.localdesk.island.plist"
mkdir -p "$DEST"
mkdir -p "$DEST/.swift-cache" "$DEST/tmp"
TMPDIR="$DEST/tmp" swiftc -O -module-cache-path "$DEST/.swift-cache" "$ROOT/helper/LocalDeskIsland.swift" -o "$BIN"
chmod 755 "$BIN"
mkdir -p "$(dirname "$PLIST")"
cat > "$PLIST" <<PL
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>com.dsh.localdesk.island</string>
  <key>ProgramArguments</key><array><string>$BIN</string></array>
  <key>RunAtLoad</key><true/>
  <key>KeepAlive</key><dict><key>SuccessfulExit</key><false/></dict>
  <key>ProcessType</key><string>Interactive</string>
</dict>
</plist>
PL
launchctl unload "$PLIST" 2>/dev/null || true
launchctl load "$PLIST"
echo "installed $BIN"
