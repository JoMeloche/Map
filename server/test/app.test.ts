import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";
import { buildApp } from "../src/app.ts";
import { ClosureStore } from "../src/closures/store.ts";
import { loadConfig } from "../src/config.ts";
import { bestAtAddress, bestNearby, toPlace } from "../src/search.ts";

const seen: string[] = [];
const photon = createServer((request, response) => {
  seen.push(request.url!);
  response.setHeader("content-type", "application/json");
  const station = {
    geometry: { type: "Point", coordinates: [-73.5665, 45.5001] },
    properties: { osm_type: "N", osm_id: 5, osm_key: "railway", osm_value: "station", name: "Gare Centrale", street: "Rue De La Gauchetière Ouest", housenumber: "895", city: "Montréal", state: "Québec" },
  };
  const building = { ...station, properties: { ...station.properties, osm_type: "W" } };
  response.end(JSON.stringify({ features: [station, building] }));
});
await new Promise<void>((done) => photon.listen(0, done));

const dir = mkdtempSync(join(tmpdir(), "map-"));
for (const d of ["map/fonts", "map/sprites", "web"]) mkdirSync(join(dir, d), { recursive: true });
writeFileSync(join(dir, "web/index.html"), "<!doctype html><title>Map</title>");
const app = await buildApp(
  {
    ...loadConfig({}),
    photonUrl: `http://localhost:${(photon.address() as AddressInfo).port}`,
    valhallaUrl: "http://localhost:1",
    mapDir: join(dir, "map"),
    webDir: join(dir, "web"),
  },
  new ClosureStore([]),
);
after(async () => {
  await app.close();
  photon.close();
});

test("searches and tidies the results", async () => {
  const r = await app.inject({ method: "POST", url: "/api/search", payload: { q: "gare centrale", lat: 45.5, lon: -73.57, lang: "fr" } });
  assert.equal(r.statusCode, 200);
  assert.equal(r.json().features.length, 1);
  assert.deepEqual(r.json().features[0].properties, {
    id: "N5", name: "Gare Centrale", label: "895 Rue De La Gauchetière Ouest, Montréal, Québec", kind: "railway:station",
  });
  assert.match(seen.at(-1)!, /lang=fr/);
  assert.equal(r.headers["cache-control"], "no-store");
});

test("names a place that has only an address", () => {
  const place = toPlace({ geometry: null, properties: { housenumber: "12", street: "Main St", city: "Kingston" } });
  assert.deepEqual([place.properties.name, place.properties.label], ["12 Main St", "Kingston"]);
});

const found = (kind: string, properties: object, at = [-79.3806, 43.6453]) => {
  const [osm_key, osm_value] = kind.split(":");
  return { geometry: { coordinates: at }, properties: { osm_key, osm_value, type: osm_key === "highway" ? "street" : "house", ...properties } };
};

test("names a nearby place rather than a footway, a postcode or a far house", () => {
  const path = found("highway:footway", { name: "PATH" });
  const postcode = found("place:postcode", { name: "M5S 2C6", type: "other" });
  const stand = found("amenity:bicycle_parking", { name: "Bikes" });
  const station = found("railway:train_station_entrance", { name: "Union Station" });
  const road = found("highway:residential", { name: "Main St" });
  const far = found("place:house", { housenumber: "9" }, [-79.37, 43.6453]);
  const at: [number, number] = [-79.3806, 43.6453];
  assert.equal(bestNearby([path, postcode, stand, station], at), station);
  assert.equal(bestNearby([path, road, far], at), road);
  assert.equal(bestNearby([path], at), path);
  assert.equal(bestNearby([], at), undefined);
});

test("puts the main place first at an address, without moving other towns up", () => {
  const stand = found("amenity:bicycle_parking", { housenumber: "100", street: "Queen St W", city: "Toronto" });
  const hall = found("amenity:townhall", { housenumber: "100", street: "Queen Street West", city: "Toronto" });
  const elsewhere = found("place:house_number", { housenumber: "100", street: "Queen Street", city: "St. Catharines" });
  assert.deepEqual(bestAtAddress([stand, elsewhere, hall]), [hall, elsewhere, stand]);
  assert.deepEqual(bestAtAddress([]), []);
});

test("answers mistakes with the documented error body", async () => {
  const cases: [string, unknown, number, string][] = [
    ["/api/search", { q: "a" }, 400, "bad_request"],
    ["/api/route", { locations: [] }, 400, "bad_request"],
    ["/api/route", { locations: [{ lat: 45.5, lon: -73.5 }, { lat: 45.6, lon: -73.6 }] }, 502, "upstream_unavailable"],
    ["/api/nothing", {}, 404, "not_found"],
  ];
  for (const [url, payload, status, code] of cases) {
    const r = await app.inject({ method: "POST", url, payload: payload as object });
    assert.deepEqual([r.statusCode, r.json().error.code], [status, code], url);
  }
  const broken = await app.inject({ method: "POST", url: "/api/route", payload: "{", headers: { "content-type": "application/json" } });
  assert.deepEqual([broken.statusCode, broken.json().error.code], [400, "bad_request"]);
});

test("serves closures with an ETag", async () => {
  const first = await app.inject("/api/closures");
  assert.equal(first.json().type, "FeatureCollection");
  const second = await app.inject({ url: "/api/closures", headers: { "if-none-match": first.headers.etag as string } });
  assert.equal(second.statusCode, 304);
});

test("serves cameras the same way", async () => {
  const r = await app.inject("/api/cameras");
  assert.deepEqual([r.statusCode, r.json().features], [200, []]);
  assert.ok(r.headers.etag);
});

test("serves a style that points only at this server", async () => {
  const r = await app.inject({ url: "/map/style/dark.json?lang=fr", headers: { host: "map.test:8080" } });
  const hosts = r.body.match(/https?:\/\/[^/"\\]+/g)!.filter((h) => h !== "https://www.openstreetmap.org");
  assert.deepEqual([...new Set(hosts)], ["http://map.test:8080"]);
  assert.equal((await app.inject("/map/style/pink.json")).statusCode, 404);
  assert.equal((await app.inject("/map/tiles/3/9/0.mvt")).statusCode, 404);
});

test("serves the web app and blocks other hosts in the browser", async () => {
  const r = await app.inject("/");
  assert.equal(r.statusCode, 200);
  assert.match(r.headers["content-security-policy"] as string, /connect-src 'self'/);
  assert.equal(r.headers["permissions-policy"], "geolocation=()");
});

test("limits each client", async () => {
  let last;
  for (let i = 0; i < 61; i++) last = await app.inject({ method: "POST", url: "/api/route", payload: {}, remoteAddress: "10.0.0.9" });
  assert.equal(last!.statusCode, 429);
  assert.ok(Number(last!.headers["retry-after"]) > 0);
});
