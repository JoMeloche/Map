#!/usr/bin/env bash
# Downloads the map and builds the routing data. Every step can be run again on its own:
#   docker compose run --rm setup [map] [routing]
set -euo pipefail

DATA=${DATA:-/data}
# Ontario and Quebec. The same bounds as REGION in src/config.ts.
BBOX=${BBOX:--95.2,41.6,-57.0,62.7}
EXTRACTS=${EXTRACTS:-ontario quebec}
fetch() { curl -fsSL --retry 5 --retry-delay 5 "$@"; }

map() {
  mkdir -p "$DATA/map/fonts" "$DATA/map/sprites"
  local assets=https://protomaps.github.io/basemaps-assets
  echo "Fonts and icons"
  local list
  list=$(mktemp)
  for font in "Noto Sans Regular" "Noto Sans Medium" "Noto Sans Italic" "Noto Sans Devanagari Regular v1"; do
    for ((i = 0; i < 65536; i += 256)); do
      printf 'url = "%s/fonts/%s/%d-%d.pbf"\noutput = "%s/map/fonts/%s/%d-%d.pbf"\n' \
        "$assets" "${font// /%20}" "$i" "$((i + 255))" "$DATA" "$font" "$i" "$((i + 255))" >>"$list"
    done
  done
  fetch --parallel --parallel-max 16 --create-dirs --config "$list"
  rm "$list"
  for flavor in light dark; do
    for file in "$flavor.json" "$flavor.png" "$flavor@2x.json" "$flavor@2x.png"; do
      fetch -o "$DATA/map/sprites/$file" "$assets/sprites/v4/$file"
    done
  done

  echo "Map tiles"
  # A new world map appears every day and stays for a week. Take the newest one that is there.
  local day build=""
  for ago in 0 1 2 3; do
    day=$(date -u -d "$ago days ago" +%Y%m%d)
    if fetch -r 0-0 -o /dev/null "https://build.protomaps.com/$day.pmtiles"; then build=$day && break; fi
  done
  [ -n "$build" ] || { echo "No recent map build was found" >&2; exit 1; }
  pmtiles extract "https://build.protomaps.com/$build.pmtiles" "$DATA/map/new.pmtiles" \
    --bbox="$BBOX" --maxzoom="${MAXZOOM:-15}" --download-threads=8
  mv "$DATA/map/new.pmtiles" "$DATA/map/basemap.pmtiles"
}

routing() {
  mkdir -p "$DATA/osm" "$DATA/valhalla"
  local files=()
  for name in $EXTRACTS; do
    echo "Roads: $name"
    fetch -o "$DATA/osm/$name.osm.pbf" "https://download.geofabrik.de/north-america/canada/$name-latest.osm.pbf"
    files+=("$DATA/osm/$name.osm.pbf")
  done
  # Roads on the border are in both files, so they have to be merged first.
  osmium merge --overwrite -o "$DATA/osm/region.osm.pbf" "${files[@]}"

  local out=$DATA/valhalla
  rm -rf "$out/tiles"
  valhalla_build_config --mjolnir-tile-dir "$out/tiles" --mjolnir-tile-extract "$out/tiles.tar" \
    --mjolnir-admin "$out/admins.sqlite" --mjolnir-timezone "" --mjolnir-traffic-extract "" \
    --service-limits-max-exclude-locations 1000 --logging-type "" >"$out/valhalla.json"
  valhalla_build_admins -c "$out/valhalla.json" "$DATA/osm/region.osm.pbf"
  valhalla_build_tiles -c "$out/valhalla.json" "$DATA/osm/region.osm.pbf"
  valhalla_build_extract -c "$out/valhalla.json" --overwrite
  rm -rf "$out/tiles" "$DATA/osm"
}

for step in "${@:-map routing}"; do
  for s in $step; do "$s"; done
done
