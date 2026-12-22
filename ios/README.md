# iPhone app

A SwiftUI app for iOS 17 and later: map, search, directions, closures and turn-by-turn navigation with voice, in
English and French. It talks only to the server described in [docs/api.md](../docs/api.md).

## Run it

You need a Mac with Xcode 26.

1. Start the real server, or the stand-in with made-up data: `python3 ios/TestServer/server.py`.
2. Open `ios/Map.xcodeproj` and run the `Map` scheme on an iPhone simulator. In the simulator, set a location in
   Features > Location. The stand-in's data is around 43.6453, -79.3806.
3. To try a trip at your desk, choose a place, tap Directions, then "Simulate this drive". Only debug builds have it.

To run it on an iPhone, set your team under Signing & Capabilities and your own `PRODUCT_BUNDLE_IDENTIFIER` in
`Config/Map.xcconfig`. The phone can't reach `localhost`, so enter your server's address in the app's settings.
Plain `http` works only for addresses on your own network.

## Layout

| Path | What it is |
| --- | --- |
| `App/` | Screens, the map and the trip logic |
| `MapCore/` | Server client, closures and route geometry. No dependencies; `swift test` runs it on a Mac or on Linux |
| `AppTests/` | Checks that Ferrostar and the server's API fit together |
| `AppUITests/` | A whole trip in the simulator, against the stand-in server |
| `TestServer/` | The stand-in server |

[MapLibre Native](https://github.com/maplibre/maplibre-native) draws the map and
[Ferrostar](https://github.com/stadiamaps/ferrostar) does the guidance. The app uses only `FerrostarCore`: Ferrostar's
ready-made screens import Apple's MapKit, which this app must not contain.

## Rules

- No MapKit, no Apple geocoding or search, no analytics, no crash reporter. See [PRIVACY.md](PRIVACY.md).
- Every request goes through `ServerOnly`, which refuses other hosts.
- Never save or log a coordinate, a search or a trip.
- Colours come from `../themes/themes.json`, which the web map and the Android app share. `Look.swift` turns them into
  SwiftUI's. Classic keeps the system's own materials.
- New text needs a French translation in `App/Localizable.xcstrings`.

## Before the App Store

- Set `MAP_SERVER_URL` to the real server, over `https`.
- Give the app its own licence text. Apple requires this sentence in it (Developer Program License Agreement,
  3.3.3 F iii): "YOUR USE OF THIS REAL TIME ROUTE GUIDANCE APPLICATION IS AT YOUR SOLE RISK. LOCATION DATA MAY NOT BE
  ACCURATE."
- `PrivacyInfo.xcprivacy` declares no collected data. That is right only while the server stores no location.
- Drive with it. No test here covers real GPS, a locked screen or sound in a car.
