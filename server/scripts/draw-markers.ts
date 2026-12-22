// Draws the marker pictures in server/markers from the colours in themes/themes.json.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { Resvg } from "@resvg/resvg-js";
import list from "../../themes/themes.json" with { type: "json" };

const SIZE = 30;
const out = join(import.meta.dirname, "../markers");

// One outline per theme, on a 30 by 30 grid. None is a circle or a diamond, because closures use those.
const SHAPES: Record<string, string> = {
  classic: "M9 2.500h12a6.500 6.500 0 0 1 6.500 6.500v12a6.500 6.500 0 0 1-6.500 6.500H9A6.500 6.500 0 0 1 2.500 21V9A6.500 6.500 0 0 1 9 2.500z",
  sunset: "M15 2A12 12 0 0 1 27 14v9.500a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V14A12 12 0 0 1 15 2z",
  circuit: "M8.500 3H28.500L21.500 27H1.500z",
};
// Drawn on a 24 by 24 grid.
const SIGNS: Record<string, string> = {
  grocery: "M3 5h2.500l2 10h10L19.500 8H6.200M9 19v.1M16 19v.1",
  gas: "M5 20V6a2 2 0 0 1 2-2h5a2 2 0 0 1 2 2v14M3.500 20h12M7.500 7.500h4v3h-4zM14 12h1.500a1.500 1.500 0 0 1 1.500 1.500V16a1.600 1.600 0 0 0 3.200 0V9L17 6",
  fast_food: "M4 10a8 5.500 0 0 1 16 0zM4 14h16M5 17.500h14a3 3 0 0 1-3 2.500H8a3 3 0 0 1-3-2.500z",
  restaurant: "M8 3.500V20.500M5 3.500V8a3 3 0 0 0 6 0V3.500M16 20.500V3.500c2.500 1.500 3.500 5 3 9h-3",
};

mkdirSync(out, { recursive: true });
for (const theme of list.themes) {
  for (const { style, colors } of [theme.light, theme.dark]) {
    const markers = list.markers.map(({ id }, i) => {
      const color = colors.markers[id as keyof typeof colors.markers];
      return `<g transform="translate(${i * SIZE})">
        <path d="${SHAPES[theme.id]}" fill="${color}" stroke="${colors.markerSign}" stroke-width="2"/>
        <g transform="translate(5.800 5.800) scale(.767)" fill="none" stroke="${colors.markerSign}" stroke-width="2.300"
          stroke-linecap="round" stroke-linejoin="round"><path d="${SIGNS[id]}"/></g></g>`;
    });
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${SIZE * markers.length} ${SIZE}">${markers.join("")}</svg>`;
    for (const scale of [1, 2]) {
      const side = SIZE * scale;
      const png = new Resvg(svg, { fitTo: { mode: "width", value: side * markers.length } }).render().asPng();
      const json = Object.fromEntries(
        list.markers.map(({ layer }, i) => [layer, { x: i * side, y: 0, width: side, height: side, pixelRatio: scale }]),
      );
      const file = join(out, style + (scale === 2 ? "@2x" : ""));
      writeFileSync(`${file}.png`, png);
      writeFileSync(`${file}.json`, `${JSON.stringify(json, null, 1)}\n`);
    }
  }
}
