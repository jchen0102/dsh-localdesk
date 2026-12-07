#!/bin/bash
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
OUT="${1:-/tmp/LocalDeskIsland}"
mkdir -p "$(dirname "$OUT")/.swift-cache"
TMPDIR="$(dirname "$OUT")" swiftc -O -module-cache-path "$(dirname "$OUT")/.swift-cache" "$ROOT/helper/LocalDeskIsland.swift" -o "$OUT"
echo "built $OUT"
