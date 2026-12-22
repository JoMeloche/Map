# Themes

`themes.json` is the one list of themes and always-shown markers. The server, the web map and both apps
read it or carry a copy, so change a name or colour here first.

| Theme | Look |
| --- | --- |
| `classic` | The original look |
| `sunset` | Sunset Coast: soft stone streets, muted sea blue, sage parks and pale sand, with pink routes and buttons. Taller buildings stand up in 3D from zoom 14, in steel blue, slate, ochre and brick. Night is the same coast after dusk |
| `circuit` | Street Circuit: concrete and asphalt by day; black with acid-lime highways at night |

Every theme has a light and a dark version, so "Same as device, Light, Dark" stays a separate choice.
All names, colours and drawings are our own. Don't add game names, logos, fonts or artwork.

- The colours in `themes.json` are for what the apps draw themselves: panels, routes, closures and pins.
- The colours of the map itself are in `server/src/themes.ts`.
- Each marker's symbol is its `sign`, an SVG path. The pictures are drawn by `server/scripts/draw-markers.ts`. Run it again after changing a marker
  colour or symbol: `npm run markers` in `server/`.
