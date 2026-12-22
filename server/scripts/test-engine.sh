#!/usr/bin/env bash
# Runs all tests, with a real Valhalla on the made-up town in test/fixtures/town.osm.
# Needs Python 3.9 or later; everything it installs or builds goes in a temporary folder.
set -euo pipefail
cd "$(dirname "$0")/.."
work=$(mktemp -d)
trap 'kill "${engine:-}" 2>/dev/null || true; rm -rf "$work"' EXIT

python3 -m venv "$work/venv"
"$work/venv/bin/pip" -q install pyvalhalla==3.9.3 osmium
"$work/venv/bin/python" - "$work" <<'PY'
import sys, osmium
for name, path in [("town", "test/fixtures/town.osm"), ("country", "setup/country.osm")]:
    with osmium.SimpleWriter(f"{sys.argv[1]}/{name}.osm.pbf") as out:
        for thing in osmium.FileProcessor(path):
            out.add(thing)
PY
bin=$("$work/venv/bin/python" -m valhalla print_bin_path)
port=${TEST_PORT:-8012}
"$work/venv/bin/valhalla_build_config" --mjolnir-tile-dir "$work/tiles" --mjolnir-tile-extract "" \
  --mjolnir-traffic-extract "" --mjolnir-admin "$work/admins.sqlite" --mjolnir-timezone "" \
  --httpd-service-listen "tcp://127.0.0.1:$port" >"$work/valhalla.json"
"$bin/valhalla_build_admins" -c "$work/valhalla.json" "$work/country.osm.pbf" >"$work/admins.log" 2>&1
"$bin/valhalla_build_tiles" -c "$work/valhalla.json" "$work/town.osm.pbf" >"$work/build.log" 2>&1
"$bin/valhalla_service" "$work/valhalla.json" 1 >"$work/service.log" 2>&1 &
engine=$!
for _ in $(seq 50); do curl -fs "http://127.0.0.1:$port/status" >/dev/null && break; sleep 0.2; done
TEST_VALHALLA_URL="http://127.0.0.1:$port" npm test
