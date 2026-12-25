#!/usr/bin/env bash
# Downloads the map and builds the routing data. Every step can be run again on its own:
#   docker compose run --rm setup [map] [routing] [places] [search]
set -euo pipefail

HERE=$(cd "$(dirname "$0")" && pwd)
DATA=${DATA:-/data}
# Ontario and Quebec. The same bounds as REGION in src/config.ts.
BBOX=${BBOX:--95.2,41.6,-57.0,62.7}
# Road data, one OpenStreetMap extract per word. Point this at a mirror if Geofabrik is unreachable.
GEOFABRIK=https://download.geofabrik.de/north-america/canada
EXTRACTS=${EXTRACTS:-$GEOFABRIK/ontario-latest.osm.pbf $GEOFABRIK/quebec-latest.osm.pbf}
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

# Downloads the OpenStreetMap data once, for the steps that need it.
region() {
  [ ! -f "$DATA/osm/region.osm.pbf" ] || return 0
  mkdir -p "$DATA/osm"
  local files=() file
  for url in $EXTRACTS; do
    echo "Roads: $url"
    file="$DATA/osm/${#files[@]}.osm.pbf"
    fetch -o "$file" "$url"
    files+=("$file")
  done
  # Roads on the border are in both files, so they have to be merged first.
  osmium merge --overwrite -o "$DATA/osm/merged.osm.pbf" "${files[@]}"
  rm "${files[@]}"
  mv "$DATA/osm/merged.osm.pbf" "$DATA/osm/region.osm.pbf"
}

routing() {
  region
  mkdir -p "$DATA/valhalla"
  local out=$DATA/valhalla
  rm -rf "$out/tiles"
  # Each thread needs memory, and compose.yaml allows 6 GB. Four threads peak at 4 GB.
  valhalla_build_config --mjolnir-concurrency 4 --mjolnir-tile-dir "$out/tiles" --mjolnir-tile-extract "$out/tiles.tar" \
    --mjolnir-admin "$out/admins.sqlite" --mjolnir-timezone "" --mjolnir-traffic-extract "" \
    --service-limits-max-exclude-locations 1000 --logging-type "" >"$out/valhalla.json"
  # Tells the engine which country it is in, and so which side of the road to drive on. The errors
  # about other countries are expected.
  osmium cat --overwrite -o "$DATA/osm/country.osm.pbf" "$HERE/country.osm"
  valhalla_build_admins -c "$out/valhalla.json" "$DATA/osm/country.osm.pbf"
  valhalla_build_tiles -c "$out/valhalla.json" "$DATA/osm/region.osm.pbf"
  valhalla_build_extract -c "$out/valhalla.json" --overwrite
  rm -rf "$out/tiles"
}

places() {
  region
  echo "Stores, gas stations and other marked places"
  mkdir -p "$DATA/map"
  # The kinds that src/places.ts shows.
  osmium tags-filter --overwrite -o "$DATA/osm/places.osm.pbf" "$DATA/osm/region.osm.pbf" \
    nwr/shop=supermarket,grocery,greengrocer,coffee,car_repair,tyres \
    nwr/amenity=fuel,fast_food,restaurant,cafe,charging_station,parking,car_wash,hospital,pharmacy,toilets,atm,bank \
    nwr/highway=rest_area,services \
    nwr/tourism=hotel,motel,camp_site,caravan_site,attraction,museum,viewpoint,zoo,aquarium,theme_park
  osmium export --overwrite -f geojsonseq -x print_record_separator=false --add-unique-id=type_id \
    --geometry-types=point,polygon -o "$DATA/map/places.new" "$DATA/osm/places.osm.pbf"
  mv "$DATA/map/places.new" "$DATA/map/places.geojsonseq"
}

search() {
  echo "Places and addresses"
  rm -rf "$DATA/photon.new"
  mkdir -p "$DATA/photon.new"
  fetch https://download1.graphhopper.com/public/north-america/canada/photon-db-canada-1.0-latest.tar.bz2 |
    lbzip2 -d | tar x -C "$DATA/photon.new"
  rm -rf "$DATA/photon"
  mv "$DATA/photon.new" "$DATA/photon"
}

[ $# -gt 0 ] || set -- map routing places search
rm -rf "$DATA/osm" # Left over if an earlier run stopped halfway.
for step in "$@"; do
  case $step in
    map | routing | places | search) "$step" ;;
    *) echo "Unknown step: $step" >&2 && exit 2 ;;
  esac
done
rm -rf "$DATA/osm"
