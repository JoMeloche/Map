# Web map

A map of Ontario and Quebec with search, directions and road closures, in English and French. It talks
only to our own server, through the API in [`docs/api.md`](../docs/api.md).

## Run it

```sh
npm install
npm run mock   # a stand-in server with made-up data, on port 8080
npm run dev    # the web map, which passes /api and /map on to port 8080
```

To use a real server, skip `npm run mock` and set its address: `MAP_SERVER=http://host:8080 npm run dev`.

`npm run build` writes `dist/`, which the server serves at `/`. `npm test` runs the unit tests.

## Privacy rules for this code

- **No outside hosts.** Fonts, icons and scripts are bundled. The built page carries a content security
  policy that blocks every connection to another host.
- **No browser location.** `navigator.geolocation` asks Google in Chrome and Apple in Safari, so using it
  would send them the user's position. People search for an address or click the map instead.
- **No places in the address bar.** Browser history can be synced to Google or Apple.
- **No places in browser storage.** Only the language, the theme, the appearance, the closure filter
  and the marker choices are saved.
- **No spell checking, autofill or page translation** on places, because browsers can send that text away.
