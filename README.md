# Map

A navigation app for iPhone, Android and the web that never sends your location to Google or Apple.

The apps talk to one server that you run yourself. It holds its own copy of the map and works out searches and
directions on its own. It covers Ontario and Quebec, in English and French.

![The web map routing around a closed part of Queen Street in Toronto](docs/images/web-map.png)

> [!NOTE]
> Map is at an early stage. There is no public server and no app store release, and neither phone app has been
> tested on a real drive. See [Known limits](#known-limits).

## Features

| | Web | Android | iPhone |
| --- | :---: | :---: | :---: |
| Place and address search | ✓ | ✓ | ✓ |
| Driving directions with alternatives | ✓ | ✓ | ✓ |
| Avoid tolls, highways or ferries | ✓ | ✓ | ✓ |
| Road closures, and routes that go around them | ✓ | ✓ | ✓ |
| Three themes, each light and dark | ✓ | ✓ | ✓ |
| Markers for gas, food, parking, washrooms and more | ✓ | ✓ | ✓ |
| Turn-by-turn navigation with voice | | ✓ | ✓ |
| Rerouting, and warnings about closures ahead | | ✓ | ✓ |
| Speed and red-light camera alerts | | ✓ | ✓ |
| Cycling and walking directions, and extra stops | ✓ | | |

## Quick start

### Look at the web map

This needs only Node.js 22.18 or later. It uses made-up data and has no background map.

```sh
cd web
npm ci
npm run mock    # a stand-in server on port 8080; leave it running
npm run dev     # in a second terminal, also in web/
```

Then open <http://localhost:5173>.

### Run the real server

This needs Docker, 8 GB of free memory and 60 GB of free disk.

```sh
cd server
docker compose run --rm setup     # downloads about 15 GB and builds the road network; slow, once
docker compose up -d --build
```

Then open <http://localhost:8080>. The server includes the web map.

Only the machine itself can open that address. The [server guide](server/README.md) shows how to reach it from a
phone, privately with Tailscale or through a proxy. It also covers data updates and the key that Ontario's
highway closures need.

### Build the phone apps

| App | You need | Guide |
| --- | --- | --- |
| Android 8 or later | JDK 17 or later and the Android SDK | [android/README.md](android/README.md) |
| iOS 17 or later | A Mac with Xcode 26 | [ios/README.md](ios/README.md) |

Debug builds of both can simulate a drive, so you can try navigation at your desk.

## Privacy

- The phone apps refuse requests to any host except your server. The web page's security policy blocks them.
- None of the clients uses a Google or Apple map, search or traffic service, or an analytics library.
- The web map has no "find me" button, because most browsers find you by asking Google or Apple.
- The server doesn't log requests or store searches and trips.

Two things to know:

- **Your server sees your trips.** It receives the exact start and end to work out a route, and your approximate
  position (about 1 km) when a phone searches. Whoever runs the server has to be trusted.
- **The phone itself can still share location.** iOS and Android can send location data to Apple and Google whichever
  app you use, and no app can prevent it. What they send, and what you can turn off, is in the
  [iPhone](ios/PRIVACY.md) and [Android](android/README.md#keeping-location-away-from-google) notes.

## How it works

```mermaid
flowchart LR
  clients["Web, Android and iPhone"] --> api["Server<br>API, map tiles, closures"]
  api --> valhalla["Valhalla<br>directions"]
  api --> photon["Photon<br>search"]
  feeds["Public closure feeds"] --> api
```

The server reads the closure feeds every 2 minutes. When a driving route follows a road that is fully closed right
now, the server looks for one that avoids it. If there is no way around, the apps warn you.

| Folder | What it is |
| --- | --- |
| [`server/`](server/README.md) | API, closures and data setup: Node.js with [Valhalla](https://github.com/valhalla/valhalla), [Photon](https://github.com/komoot/photon) and [Protomaps](https://protomaps.com) |
| [`web/`](web/README.md) | Web map: Preact and [MapLibre](https://maplibre.org) |
| [`android/`](android/README.md) | Android app: Kotlin, MapLibre and [Ferrostar](https://github.com/stadiamaps/ferrostar) |
| [`ios/`](ios/README.md) | iPhone app: SwiftUI, MapLibre and Ferrostar |
| [`docs/api.md`](docs/api.md) | The API between them. Change it in the same pull request as the code |

## Known limits

- **No live traffic.** Arrival times are estimates without it.
- **Closures are incomplete.** Québec 511, Toronto, Ottawa and Montréal work. Ontario 511 is off until you add a key,
  and has only been tested with sample records. Montréal's live feed stopped answering in December 2026, so the app
  reads the city's daily list of street work instead. It has no accidents. The city's
  points are often off the closed street, so the server finds the block by its street names. When it can't, the
  closure is shown but routes may not avoid it. Gatineau's city streets are missing, because no public feed was found.
- **Closures can be missed.** The feeds can be wrong or late, and some describe a closure only in words. Follow the
  signs on the road.
- **Only the recommended route is checked for closures**, not the alternatives.
- **Camera alerts are incomplete.** They cover Quebec's official list, and red-light cameras in Toronto, Ottawa, Peel
  and York. Ontario ended municipal speed cameras in November 2025.
- **The phone apps have run only in simulators**, not with real GPS or in a car. Spoken camera alerts haven't been
  heard yet.
- **The full Docker setup hasn't been run from start to finish.** Its images build in CI, and its parts have been run
  separately.

## Data

Map, search and road data are © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright), under the Open
Database License. Closures and cameras come from:

| Source | Licence |
| --- | --- |
| [Québec 511](https://www.quebec511.info) | Ministère des Transports et de la Mobilité durable, CC-BY 4.0 |
| [Ville de Montréal](https://donnees.montreal.ca/dataset/info-travaux) | CC-BY 4.0 |
| [City of Toronto](https://open.toronto.ca/dataset/road-restrictions/) | Open Government Licence – Toronto |
| [City of Ottawa](https://traffic.ottawa.ca/en/opendata) | Not named on the feed's page, still to confirm with the city |
| [Ontario 511](https://511on.ca) | Open Government Licence – Ontario |
| Region of Peel, cameras only | Open Data Licence for The Regional Municipality of Peel (Version 1.0) |
| York Region, cameras only | The Regional Municipality of York's Open Data Licence |

## Licence

No licence has been chosen for this code yet.
