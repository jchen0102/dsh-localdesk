#!/bin/bash
set -euo pipefail
PLIST="$HOME/Library/LaunchAgents/com.dsh.localdesk.island.plist"
launchctl unload "$PLIST" 2>/dev/null || true
rm -f "$PLIST"
pkill -f "dsh-localdesk/LocalDeskIsland" 2>/dev/null || true
rm -f "$HOME/Library/Application Support/dsh-localdesk/LocalDeskIsland"
echo "uninstalled"
