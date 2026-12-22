# Server API

The web, Android and iPhone clients talk to this server and to nothing else. The server lives in
`server/`. This file is the contract: change it in the same pull request as any change to the API.

Conventions

- `BASE` is the server address, for example `http://localhost:8080`. On the Android emulator use
  `http://10.0.2.2:8080`.
- Coordinates are WGS 84. GeoJSON uses `[longitude, latitude]`.
- Times are ISO 8601 in UTC.
- **Never put a coordinate or a search text in a URL.** Anything that says where someone is goes in a
  POST body, so that it can't end up in a proxy or access log. The server logs neither bodies nor
  client addresses.
- Every error has a non-2xx status and the body
  `{"error": {"code": "no_route", "message": "Readable text"}}`. The codes are `bad_request`,
  `outside_region`, `no_route`, `rate_limited`, `upstream_unavailable` and `not_found`.
- The first region is Ontario and Quebec.

## `GET /api/health`

`200` when the server is up. Each part is `ok`, `degraded` or `down`.

```json
{"status": "ok", "parts": {"routing": "ok", "search": "ok", "basemap": "ok", "closures": "ok"}}
```

## `POST /api/route`

Takes a [Valhalla route request](https://valhalla.github.io/valhalla/api/route/api-reference/) and
returns an OSRM-format response with voice and banner instructions. That is what Ferrostar's built-in
Valhalla route provider sends and reads, so in the apps **use `BASE/api/route` as the Valhalla
endpoint URL**, with the `auto` profile.

```json
{
  "locations": [{"lat": 43.6453, "lon": -79.3806}, {"lat": 45.5019, "lon": -73.5674}],
  "costing": "auto",
  "costing_options": {"auto": {"use_tolls": 0.5, "use_highways": 1.0, "use_ferry": 0.5}},
  "language": "en-CA",
  "units": "kilometers",
  "alternates": 2
}
```

| Field | Rule |
| --- | --- |
| `locations` | Required, 2 to 10. `lat`, `lon`, and optionally `heading`, `heading_tolerance`, `type`, `street_side_tolerance`, `search_cutoff` and `radius` |
| `costing` | `auto` (default), `bicycle` or `pedestrian` |
| `costing_options.auto` | Only `use_tolls`, `use_highways` and `use_ferry`, each 0 to 1 |
| `language` | `en-CA` (default), `en-US` or `fr-FR` |
| `units` | `kilometers` (default) or `miles` |
| `alternates` | 0 (default) to 2, only with exactly two locations |

Other fields are ignored, not refused. The server always sets the format and the instruction options.

The response is an OSRM route response. Geometry is an encoded polyline with **precision 6**.
`routes[0]` is the recommended route. One extra top-level member describes closures:

```json
{
  "code": "Ok",
  "routes": [
    {"distance": 541000.0, "duration": 19800.0, "geometry": "...", "legs": []}
  ],
  "waypoints": [],
  "closures": {
    "avoided": ["quebec511:149555"],
    "remaining": [],
    "updated_at": "2026-12-22T12:10:00Z"
  }
}
```

- `avoided`: closures the recommended route goes around.
- `remaining`: full closures still on the recommended route, because there is no way around them or the
  destination is inside one. Warn the driver.
- The ids match the features of `GET /api/closures`.
- Closures are avoided for `auto` only. Durations do not include traffic, so label arrival times as
  estimates without traffic.

To reroute, send the same request again from the current position. Include `heading`, in degrees from
north, when the vehicle is moving.

## `POST /api/search`

Search as you type. Wait about 200 ms after the last key press, and drop answers that arrive late.

```json
{"q": "gare centrale", "lat": 45.50, "lon": -73.57, "limit": 8, "lang": "fr"}
```

`q` is required, 2 to 200 characters. `lat` and `lon` are optional and favour nearby results; round
them to two decimals before sending, which is precise enough for that. `limit` is 1 to 20, default 8.
`lang` is `en` (default) or `fr`.

```json
{
  "type": "FeatureCollection",
  "features": [{
    "type": "Feature",
    "geometry": {"type": "Point", "coordinates": [-73.5665, 45.5001]},
    "properties": {
      "id": "N123456",
      "name": "Gare Centrale",
      "label": "895 Rue De La Gauchetière Ouest, Montréal, Québec",
      "kind": "railway:station"
    }
  }]
}
```

`name` is always present. `label` is the rest of the address and can be empty. No match is an empty
`features` list, not an error.

## `POST /api/reverse`

`{"lat": 45.5001, "lon": -73.5665, "lang": "en"}` returns the same shape with at most one feature:
the nearest place or address within 50 m, or else the road.

## `GET /api/closures`

Every current closure and disruption in the region, as one GeoJSON file. There is deliberately no area
filter, because an area would tell the server where the user is. Filter on the device.

The answer has an `ETag`. Send `If-None-Match` and expect `304`. Refresh every 2 minutes while a map is
on screen or a trip is running.

```json
{
  "type": "FeatureCollection",
  "updated_at": "2026-12-22T12:10:00Z",
  "sources": [{
    "id": "quebec511",
    "name": "Québec 511",
    "attribution": "Ministère des Transports et de la Mobilité durable, CC-BY 4.0",
    "url": "https://www.quebec511.info",
    "updated_at": "2026-12-22T12:10:00Z",
    "status": "ok"
  }],
  "features": [{
    "type": "Feature",
    "id": "quebec511:149555",
    "geometry": {"type": "LineString", "coordinates": [[-73.52, 45.59], [-73.51, 45.58]]},
    "properties": {
      "id": "quebec511:149555",
      "source": "quebec511",
      "severity": "partial",
      "cause": "construction",
      "road": "A-25",
      "direction": "both",
      "title": "Refurbishment of structures",
      "description": "1 of 3 lanes closed at all times",
      "starts_at": "2026-12-14T10:00:00Z",
      "ends_at": "2027-08-02T09:00:00Z",
      "updated_at": "2026-12-14T14:35:00Z"
    }
  }]
}
```

| Property | Values |
| --- | --- |
| `source` | `ontario511`, `quebec511`, `montreal`, `toronto`, `ottawa`, `gatineau` |
| `severity` | `closed` (no traffic can pass; routes avoid it), `partial` (some lanes), `info` |
| `cause` | `construction`, `incident`, `event`, `weather`, `other` |
| `direction` | `N`, `S`, `E`, `W`, `both` or `unknown` |
| `road`, `starts_at`, `ends_at`, `updated_at` | May be `null` |

The geometry is a `Point`, `LineString` or `MultiLineString`. Text is in the publisher's language, so it
can be French for an English user. A source's `status` is `ok`, `stale` (showing older data) or
`disabled` (no API key, or no public feed, as for `gatineau`). Show each closure's source and age, because the publishers don't
guarantee accuracy.

## `GET /map/style/light.json` and `/map/style/dark.json`

A complete MapLibre style. Add `?lang=fr` for French labels. Give this URL to MapLibre and it loads the
tiles, fonts and icons from the same server:

- `/map/tiles/{z}/{x}/{y}.mvt`, zoom 0 to 15
- `/map/fonts/{fontstack}/{range}.pbf`
- `/map/sprites/{light|dark}.json` and `.png`, with `@2x`

Draw your own route and closure layers below the first `symbol` layer so labels stay readable.

## Attribution

Show `© OpenStreetMap contributors` on every map, and the `attribution` of each closure source on an
"About the data" screen.

## Web client

The server serves the built web app from `web/dist` at `/`. During development, proxy `/api` and `/map`
to `BASE`. The page is sent with a content security policy that allows connections only to this server,
so a stray request to any other host fails. Browser location is switched off too, because browsers get it
from Google or Apple.

## Limits

About 60 route and 300 search requests a minute per client. Beyond that the answer is `429` with
`Retry-After`. Client addresses are held in memory only, for the current minute.
