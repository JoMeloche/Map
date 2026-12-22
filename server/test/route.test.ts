import assert from "node:assert/strict";
import { test } from "node:test";
import { type Closure, type Direction, makeClosure } from "../src/closures/types.ts";
import type { Position } from "../src/geo.ts";
import { askValhalla, readRouteRequest, routeAroundClosures } from "../src/route.ts";

// These run against a real Valhalla built from fixtures/town.osm; see scripts/test-engine.sh.
const engine = process.env.TEST_VALHALLA_URL;
const options = { skip: engine ? false : "needs TEST_VALHALLA_URL" };

// The town has South, Main and North Street running east-west and six avenues crossing them.
const MAIN = 44.2318;
const west = { lat: MAIN, lon: -76.4999 };
const east = { lat: MAIN, lon: -76.4876 };
const request = () => readRouteRequest({ locations: [west, east] });

function closed(coordinates: Position[], extra: Partial<Closure["properties"]> = {}): Closure {
  return makeClosure({ type: "LineString", coordinates }, {
    id: "test:1", source: "test", severity: "closed", cause: "construction", road: null,
    direction: "both", title: "", description: "", starts_at: null, ends_at: null, updated_at: null,
    ...extra,
  });
}
const mainStreet = (extra = {}) => closed([[-76.495, MAIN], [-76.4925, MAIN]], extra);
const names = (r: any) => r.routes[0].legs[0].steps.map((s: any) => s.name);
const ask = askValhalla(engine ?? "");

test("accepts only known fields and places in the region", () => {
  const r = readRouteRequest({ locations: [{ ...west, heading: 90, secret: 1 }, east], format: "json", alternates: 9, other: true });
  assert.equal(r.format, "osrm");
  assert.equal(r.alternates, 0);
  assert.equal(r.other, undefined);
  assert.deepEqual((r.locations as any[])[0], { ...west, type: "break", heading: 90 });
  assert.throws(() => readRouteRequest({ locations: [west] }), { code: "bad_request" });
  assert.throws(() => readRouteRequest({ locations: [west, { lat: 48.85, lon: 2.35 }] }), { code: "outside_region" });
  assert.throws(() => readRouteRequest(null), { code: "bad_request" });
});

test("takes the direct way when nothing is closed", options, async () => {
  const r = await routeAroundClosures(request(), [], ask);
  assert.deepEqual([...new Set(names(r))], ["Main Street"]);
  assert.deepEqual(r.closures, { avoided: [], remaining: [] });
});

test("goes around a closed block", options, async () => {
  const r = await routeAroundClosures(request(), [mainStreet()], ask);
  assert.ok(names(r).some((n: string) => /North|South/.test(n)), names(r).join());
  assert.deepEqual(r.closures, { avoided: ["test:1"], remaining: [] });
});

test("drives through partial closures and past closed cross streets", options, async () => {
  const third = closed([[-76.495, 44.23], [-76.495, 44.2336]], { id: "test:2" });
  const r = await routeAroundClosures(request(), [mainStreet({ severity: "partial" }), third], ask);
  assert.deepEqual([...new Set(names(r))], ["Main Street"]);
  assert.deepEqual(r.closures.avoided, []);
});

test("ignores a closure of the other direction", options, async () => {
  const detours = async (direction: Direction) =>
    (await routeAroundClosures(request(), [mainStreet({ direction })], ask)).closures.avoided.length;
  assert.equal(await detours("W"), 0);
  assert.equal(await detours("E"), 1);
});

test("warns when the destination is on the closed road", options, async () => {
  const r = await routeAroundClosures(
    readRouteRequest({ locations: [west, { lat: MAIN, lon: -76.4937 }] }), [mainStreet()], ask,
  );
  assert.equal(r.code, "Ok");
  assert.deepEqual(r.closures.remaining, ["test:1"]);
});

test("uses a lone point only when the road name agrees", options, async () => {
  const point = (road: string) =>
    makeClosure({ type: "Point", coordinates: [-76.4937, MAIN] }, mainStreet({ road }).properties);
  const avoided = async (road: string) =>
    (await routeAroundClosures(request(), [point(road)], ask)).closures.avoided.length;
  assert.equal(await avoided("Main St"), 1);
  assert.equal(await avoided("Bridge St"), 0);
});

test("includes voice, banners and speed limits", options, async () => {
  const leg = (await routeAroundClosures(request(), [], ask)).routes[0].legs[0];
  assert.ok(leg.steps[0].voiceInstructions.length > 0);
  assert.ok(leg.steps[0].bannerInstructions.length > 0);
  assert.equal(leg.annotation.maxspeed[0].speed, 50);
  assert.equal(leg.steps[0].driving_side, "right");
});
