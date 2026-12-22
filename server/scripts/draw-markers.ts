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
mkdirSync(out, { recursive: true });
for (const theme of list.themes) {
  for (const { style, colors } of [theme.light, theme.dark]) {
    const markers = list.markers.map(({ id, sign }, i) => {
      const color = colors.markers[id as keyof typeof colors.markers];
      return `<g transform="translate(${i * SIZE})">
        <path d="${SHAPES[theme.id]}" fill="${color}" stroke="${colors.markerSign}" stroke-width="2"/>
        <g transform="translate(5.800 5.800) scale(.767)" fill="none" stroke="${colors.markerSign}" stroke-width="2.300"
          stroke-linecap="round" stroke-linejoin="round"><path d="${sign}"/></g></g>`;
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
