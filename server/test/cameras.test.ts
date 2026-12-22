import assert from "node:assert/strict";
import { test } from "node:test";
import { CameraStore } from "../src/cameras/index.ts";
import { addCameras, camerasOnRoute } from "../src/cameras/match.ts";
import { parseOttawa } from "../src/cameras/ottawa.ts";
import { parsePeel } from "../src/cameras/peel.ts";
import { parseQuebec, readRoads } from "../src/cameras/quebec.ts";
import { parseToronto } from "../src/cameras/toronto.ts";
import { type Camera, makeCamera } from "../src/cameras/types.ts";
import { parseYork } from "../src/cameras/york.ts";
import type { Position } from "../src/geo.ts";
import { askValhalla, readRouteRequest, routeAroundClosures } from "../src/route.ts";

const NOW = new Date("2026-12-22T17:00:00Z");

const site = (typeAppareil: string, description: string, extra = {}) => ({
  type: "Feature",
  geometry: { type: "Point", coordinates: [-73.6553, 45.4961] },
  properties: { typeAppareil, description, urlImage: "https://example.test/fiche.aspx?idSite=3", dateFinService: "", ...extra },
});

test("reads Quebec's kinds of camera, and leaves out ended sites", () => {
  const read = (type: string, extra = {}) => parseQuebec({ features: [site(type, "Rue Berri", extra)] }, NOW);
  assert.equal(read("Radar photo fixe")[0]!.properties.kind, "speed");
  assert.equal(read("Radar photo mobile")[0]!.properties.kind, "mobile_speed");
  assert.equal(read("Appareil de surveillance au feu rouge")[0]!.properties.kind, "red_light");
  assert.equal(read("Radar photo fixe et surveillance au feu rouge")[0]!.properties.kind, "speed_and_red_light");
  assert.equal(read("Radar photo fixe", { dateFinService: "2026-12-01T00:00:00" }).length, 0);
  assert.equal(read("Radar photo fixe", { dateFinService: "2027-12-01T00:00:00" }).length, 1);
});

test("reads the direction and road a Quebec camera watches", () => {
  const read = (text: string) => parseQuebec({ features: [site("Radar photo fixe", text)] }, NOW)[0]!.properties;
  const lights = read("Boulevard Décarie en direction nord, à l'intersection de la rue Paré");
  assert.deepEqual([lights.id, lights.heading, lights.roads], ["quebec:3", 0, ["Boulevard Décarie"]]);
  assert.equal(read("Boulevard des Laurentides, à l'intersection du boulevard Dagenais Ouest, en direction sud-est").heading, 135);
  assert.equal(read("Boulevard Henri-Bourassa Est, entre la rue Lajeunesse et la bretelle de sortie, en direction sud.").heading, null);

  assert.deepEqual(readRoads("Boulevard Lacroix (route 173) en direction sud, à l'intersection de la 114e Rue"), ["Boulevard Lacroix", "route 173"]);
  assert.deepEqual(readRoads("Route 112 en direction nord-est, dénommée boulevard Frontenac Est, à l'intersection du boulevard Ouellet"), ["Route 112", "boulevard Frontenac Est"]);
  assert.deepEqual(readRoads("Route 112, à partir de la limite municipale de Richelieu"), ["Route 112"]);
  assert.deepEqual(readRoads("Chemin Pink et boulevard Saint-Raymond, entre X et Y; ainsi que rue Z, entre V et W"), ["Chemin Pink", "boulevard Saint-Raymond", "rue Z"]);
  assert.deepEqual(readRoads("Chemins publics composant le secteur Vénus délimité par l'avenue Lapierre"), []);
});

test("reads Toronto and Ottawa red-light cameras", () => {
  const [toronto] = parseToronto({
    features: [{
      geometry: { type: "MultiPoint", coordinates: [[-79.5955, 43.6867]] },
      properties: { RLC: "6024", NAME: "Dixon Rd And Carlingview Dr", LINEAR_NAME_FULL_1: "Dixon Rd", LINEAR_NAME_FULL_2: "Carlingview Dr", MAIN: "DIXON RD", SIDE1: "None" },
    }],
  });
  assert.deepEqual(toronto!.properties, {
    id: "toronto:6024", source: "toronto", kind: "red_light", name: "Dixon Rd And Carlingview Dr", heading: null,
    roads: ["Dixon Rd", "Carlingview Dr", "DIXON RD"],
  });

  const ottawa = (location: string) =>
    parseOttawa({ red_light_cameras: [{ id: 1, location, direction: "Eastbound", latitude: 45.41, longitude: -75.7 }] })[0]!.properties;
  assert.equal(ottawa("Bank Street & Hunt Club Road").heading, 90);
  assert.deepEqual(ottawa("Carline Avenue and Merivale Road").roads, ["Carling Avenue", "Merivale Road"]);
  assert.deepEqual(ottawa("Heron Road 155m west of Bank Street").roads, ["Heron Road", "Bank Street"]);
});

test("reads Peel and York red-light cameras", () => {
  const geometry = { type: "Point", coordinates: [-79.7345, 43.709] };
  const [peel] = parsePeel({
    features: [{ geometry, properties: { CAMERA_NUM: 26, NAME: "Queen Street East @ West Drive", Street: "Queen Street East", StrInt1: "West Drive", StrInt2: " " } }],
  });
  assert.deepEqual([peel!.id, peel!.properties.roads], ["peel:26", ["Queen Street East", "West Drive"]]);

  const york = (LIFECYCLESTATUS: string) =>
    parseYork({ features: [{ geometry, properties: { AssetID: "3054 ", LOCATIONDESC: "Weston Road and Colossus Road / Rowntree Dairy Road", LIFECYCLESTATUS } }] });
  assert.deepEqual([york("Active")[0]!.id, york("Active")[0]!.properties.roads], ["york:3054", ["Weston Road", "Colossus Road", "Rowntree Dairy Road"]]);
  assert.equal(york("Retired").length, 0);
});

test("keeps the last list when a feed breaks or comes back empty", async () => {
  let cameras: Camera[] | null = [camera()];
  const source = {
    id: "test", name: "Test", attribution: "Test", url: "https://example.test", enabled: true,
    load: async () => cameras ?? Promise.reject(new Error("HTTP 500")),
  };
  const store = new CameraStore([source], { now: () => NOW });
  await store.refresh();
  cameras = null;
  await store.refresh();
  assert.equal(store.current().length, 1);
  assert.equal(JSON.parse(store.geojson().body).sources[0].status, "stale");
});

// A street running east for 2 km, then back on the parallel street 100 m north of it.
const LAT = 44.2318;
const NORTH = LAT + 0.0009;
const [WEST, EAST] = [-76.5, -76.475];
const encode = (line: Position[]) => {
  let text = "";
  let last = [0, 0];
  for (const [lon, lat] of line) {
    const now = [Math.round(lat * 1e6), Math.round(lon * 1e6)];
    for (const i of [0, 1]) {
      const d = now[i]! - last[i]!;
      let v = d < 0 ? ~(d << 1) : d << 1;
      for (; v >= 32; v >>= 5) text += String.fromCharCode((32 | (v & 31)) + 63);
      text += String.fromCharCode(v + 63);
    }
    last = now;
  }
  return text;
};
const out: Position[] = [[WEST, LAT], [EAST, LAT]];
const back: Position[] = [[EAST, NORTH], [WEST, NORTH]];
const route = () => ({
  geometry: encode([...out, ...back]),
  legs: [{
    steps: [
      { name: "Main Street", geometry: encode(out), distance: 1992 },
      { name: "King Street", ref: "2", geometry: encode(back), distance: 1992 },
    ],
  }],
});
function camera(extra: Partial<Camera["properties"]> = {}, at: Position = [-76.4875, LAT + 0.0001]): Camera {
  return makeCamera(at, { id: "test:1", source: "test", kind: "red_light", name: "Main & Bay", heading: null, roads: ["Main St", "Bay St"], ...extra });
}

test("places a camera on the route", () => {
  const [found, ...more] = camerasOnRoute(route(), [camera()]);
  assert.equal(more.length, 0);
  assert.ok(Math.abs(found!.distance - 996) < 3, String(found!.distance));
  assert.deepEqual(found!.location.map((n) => +n.toFixed(5)), [-76.4875, LAT]);
  assert.deepEqual([found!.id, found!.kind, found!.name], ["test:1", "red_light", "Main & Bay"]);
});

test("leaves out cameras for other roads, for the other direction, or far away", () => {
  assert.equal(camerasOnRoute(route(), [camera({ roads: ["Highway 401"] })]).length, 0);
  assert.equal(camerasOnRoute(route(), [camera({ heading: 270 })]).length, 0);
  assert.equal(camerasOnRoute(route(), [camera({ heading: 60 })]).length, 1);
  assert.equal(camerasOnRoute(route(), [camera({}, [-76.4875, LAT - 0.0007])]).length, 0);
});

test("lists each drive past a camera, in order", () => {
  const both = camera({ id: "test:2", roads: [] }, [-76.48, (LAT + NORTH) / 2]);
  const found = camerasOnRoute(route(), [both, camera()]);
  assert.deepEqual(found.map((c) => c.id), ["test:1", "test:2", "test:2"]);
  assert.ok(found[1]!.distance < found[2]!.distance);
});

const engine = process.env.TEST_VALHALLA_URL;
test("finds a camera on a real route", { skip: engine ? false : "needs TEST_VALHALLA_URL" }, async () => {
  const request = readRouteRequest({ locations: [{ lat: LAT, lon: -76.4999 }, { lat: LAT, lon: -76.4876 }] });
  const answer = await routeAroundClosures(request, [], askValhalla(engine!));
  addCameras(answer.routes, [camera({}, [-76.4925, LAT]), camera({ heading: 270 }, [-76.4925, LAT])]);
  const [found, ...more] = answer.routes[0].cameras;
  assert.equal(more.length, 0);
  assert.ok(Math.abs(found.distance - 590) < 10, String(found.distance));
});
