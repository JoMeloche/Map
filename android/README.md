# Android app

Search, directions, turn-by-turn voice guidance and road closures for Ontario and Quebec. The app talks to
one server, described in [`docs/api.md`](../docs/api.md), and to nothing else.

## Build

Needs JDK 17 or later and the Android SDK (Android Studio installs both).

```sh
./gradlew :app:installDebug                      # build and install on a connected phone or emulator
./gradlew check                                  # tests, lint and the check for tracking libraries
./gradlew -PcoreOnly=true :core:test             # tests only, without the Android SDK
./gradlew :app:assembleRelease -PmapServer=https://map.example.org
```

A debug build connects to `http://10.0.2.2:8080`, which is port 8080 of the computer that runs the emulator.
Another address can be entered in the app. Release builds accept only `https://` addresses. A release build
has to be signed before a phone will install it.

Debug builds have a **Simulate drive** button next to **Start**, which drives the route without GPS.

## Layout

| Path | What it is |
| --- | --- |
| `core/` | Plain Kotlin: the API client, closure matching, formatting. Has the tests |
| `app/.../trip/` | GPS, voice, route planning and the running trip |
| `app/.../ui/` | The screens, in Jetpack Compose |

Guidance and rerouting come from [Ferrostar](https://github.com/stadiamaps/ferrostar), the map from
[MapLibre](https://maplibre.org).

## Keeping location away from Google

| Where it could leak | What the app does |
| --- | --- |
| Google Play services | Not used. `checkNoTrackers` fails the build if such a library, or an analytics or crash library, is added, even indirectly |
| Android's location service | Reads only the `gps` provider. The `fused` and `network` providers usually come from Google. Ferrostar's own location class prefers `fused`, so `GpsLocationProvider` replaces it |
| Other hosts | API and map requests share one HTTP client, which refuses every host except the configured server and doesn't follow redirects |
| Spoken directions | Only voices stored on the phone. Online voices receive each street name |
| Keyboard | The search box asks the keyboard not to learn from what is typed |
| Backups | Off, because Android backs up to Google Drive |

What an app can't prevent:

- Android can share location with Google by itself, through **Google Location Accuracy** and other apps. The
  settings screen explains how to turn that off.
- To find satellites faster, a phone may ask an assistance server that its maker chose, which is often
  Google's. That request can include the cell tower in use.
- The keyboard is free to ignore the request not to learn.
