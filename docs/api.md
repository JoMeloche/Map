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
| `source` | `ontario511`, `quebec511`, `montreal`, `toronto` |
| `severity` | `closed` (no traffic can pass; routes avoid it), `partial` (some lanes), `info` |
| `cause` | `construction`, `incident`, `event`, `weather`, `other` |
| `direction` | `N`, `S`, `E`, `W`, `both` or `unknown` |
| `road`, `starts_at`, `ends_at`, `updated_at` | May be `null` |

The geometry is a `Point`, `LineString` or `MultiLineString`. Text is in the publisher's language, so it
can be French for an English user. A source's `status` is `ok`, `stale` (showing older data) or
`disabled` (for example, no API key). Show each closure's source and age, because the publishers don't
guarantee accuracy.

## Speed and red-light cameras

`POST /api/route` tells the client which cameras each route drives past, so the phone never has to ask
about cameras near it. The server compares its own list with the route it has just worked out. Every
route in the answer, alternatives included, has a `cameras` list, in driving order:

```json
{"distance": 541000.0, "geometry": "...", "legs": [], "cameras": [{
  "id": "quebec:3",
  "kind": "red_light",
  "name": "Boulevard Décarie en direction nord, à l'intersection de la rue Paré",
  "distance": 12430,
  "location": [-73.65531, 45.49612]
}]}
```

- `distance` is in metres from the start of the route. `location` is the point on the route's line.
- `name` is the publisher's text, often French. Show it if there is room, but don't speak it.
- The same `id` can appear twice when a route passes the same camera twice.
- The list is empty for `bicycle` and `pedestrian`. Treat a missing list, from an older server, as empty,
  and ignore a `kind` you don't know.

| `kind` | Meaning | Alert, English | Alert, French |
| --- | --- | --- | --- |
| `red_light` | Red-light camera | Red-light camera ahead | Caméra de feu rouge devant |
| `speed` | Fixed speed camera | Speed camera ahead | Radar photo devant |
| `speed_and_red_light` | Both at one intersection | Speed and red-light camera ahead | Radar photo et caméra de feu rouge devant |
| `mobile_speed` | Road where a movable speed camera is sometimes set up | Possible mobile speed camera ahead | Radar photo mobile possible |

How to alert, the same on both phones:

- Alert during turn-by-turn directions only, when the camera is ahead by 15 seconds at the current speed,
  but never less than 200 m or more than 500 m.
- Show the alert with the distance until the camera is passed, and speak its text once. Don't talk over a
  turn instruction, and stay silent when voice is off.
- When two cameras are due together, speak only the nearer one. After a new route, don't repeat an `id`
  that was announced in the last 2 minutes.
- Work out the distance on the phone from the trip's progress. Send nothing for it.
- One "Camera alerts" setting turns all of this on or off. It is on by default and saved on the device.
- Next to the setting, say that the list isn't complete.

`GET /api/cameras` is the whole list as GeoJSON, with the same `sources` as `GET /api/closures` and an
`ETag`. Alerts don't need it. Use it for the attributions on the "About the data" screen.
`GET /api/health` has a `cameras` part too.

What the list covers:

| Source | Cameras |
| --- | --- |
| `quebec` | Every photo radar and red-light camera site that the province publishes. For a mobile one there is a single point for a stretch of road, so the alert comes near that point only |
| `toronto` | Red-light cameras. The city doesn't say which approach is watched, so the alert comes on all of them |
| `ottawa` | Red-light cameras |
| `peel`, `york` | Red-light cameras on regional roads, on all approaches as in Toronto |

Ontario ended municipal speed cameras on November 14, 2025, so there are no speed alerts there. Red-light
cameras in the rest of Ontario are missing.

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
