#!/usr/bin/env bash
# Build dist/tag-pills-<version>.xpi from src/. Needs `zip`, or falls back to python3.
# On NixOS without zip installed: nix shell nixpkgs#zip -c ./build.sh
set -euo pipefail
cd "$(dirname "$0")"

version=$(python3 -c 'import json;print(json.load(open("src/manifest.json"))["version"])')
out="dist/tag-pills-${version}.xpi"
mkdir -p dist
rm -f "$out"

if command -v zip >/dev/null; then
  (cd src && zip -r -X -q "../$out" .)
else
  python3 - "$out" <<'PY'
import os, sys, zipfile
with zipfile.ZipFile(sys.argv[1], "w", zipfile.ZIP_DEFLATED) as z:
    for d, _, files in os.walk("src"):
        for f in sorted(files):
            p = os.path.join(d, f)
            z.write(p, os.path.relpath(p, "src"))
PY
fi
echo "built $out"
