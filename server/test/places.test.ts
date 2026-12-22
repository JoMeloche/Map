import assert from "node:assert/strict";
import { test } from "node:test";
import { arrange, type MarkedPlace, readPlace } from "../src/places.ts";

const line = (id: string, properties: object, geometry: object = { type: "Point", coordinates: [0, 0] }) =>
  JSON.stringify({ type: "Feature", id, geometry, properties });

test("reads a place drawn as a building", () => {
  const square = { type: "MultiPolygon", coordinates: [[[[-90, 0], [90, 0], [90, 10], [-90, 0]]]] };
  const place = readPlace(line("a84", { shop: "supermarket", amenity: "fuel", brand: "Fresh", "addr:street": "Main St", "addr:housenumber": "1", "addr:city": "Guelph" }, square))!;
  assert.deepEqual([place.id, place.kind, place.name, place.address, place.x], ["W42", "grocery", "Fresh", "1 Main St, Guelph", 0.5]);
  assert.equal(readPlace(line("a85", { amenity: "restaurant" }))!.id, "R42");
});

test("leaves out private pumps and other kinds", () => {
  assert.equal(readPlace(line("n1", { amenity: "fuel", access: "private" })), null);
  assert.equal(readPlace(line("n1", { amenity: "school" })), null);
  assert.equal("name" in readPlace(line("n1", { amenity: "fuel" }))!, false);
});

test("thins places out from afar, without ever hiding one again on the way in", () => {
  const places: MarkedPlace[] = Array.from({ length: 400 }, (_, i) => ({
    id: `N${i}`, kind: "gas", x: 0.28 + (i % 20) * 2e-5, y: 0.36 + Math.floor(i / 20) * 2e-5, ...(i % 3 && { name: `Gas ${i}` }),
  }));
  const tiles = arrange(places);
  const shown = [10, 11, 12, 13, 14].map(
    (z) => new Set([...tiles].filter(([key]) => key.startsWith(`${z}/`)).flatMap(([, tile]) => tile.map((t) => t.place.id))),
  );
  assert.ok(shown[0]!.size < 40);
  assert.equal(shown[4]!.size, 400);
  for (let i = 1; i < shown.length; i++) assert.ok([...shown[i - 1]!].every((id) => shown[i]!.has(id)));
});

test("sorts places into kinds", () => {
  const kind = (tags: object) => readPlace(line("n1", tags))?.kind ?? null;
  assert.equal(kind({ amenity: "fast_food", cuisine: "coffee_shop;donut" }), "coffee");
  assert.equal(kind({ amenity: "fast_food", cuisine: "burger" }), "fast_food");
  assert.equal(kind({ amenity: "bank" }), null);
  assert.equal(kind({ amenity: "bank", atm: "yes" }), "atm");
  assert.equal(kind({ amenity: "toilets", access: "customers" }), null);
  assert.equal(kind({ highway: "services" }), "rest_area");
  assert.equal(kind({ tourism: "viewpoint" }), null);
  assert.equal(kind({ tourism: "viewpoint", name: "Dufferin Terrace" }), "sight");
});

test("shows parking only where it looks open to everyone", () => {
  const parking = (tags: object) => readPlace(line("n1", { amenity: "parking", ...tags }));
  assert.equal(parking({}), null);
  assert.equal(parking({ name: "Plaza", access: "customers" }), null);
  assert.equal(parking({ fee: "yes" })!.kind, "parking");
  assert.equal(parking({ access: "customers", park_ride: "bus" })!.park_ride, true);
  assert.equal("park_ride" in parking({ name: "Green P", park_ride: "no" })!, false);
});

test("reads plugs and power however they are written", () => {
  const station = (tags: object) => {
    const { plugs, power_kw } = readPlace(line("n1", { amenity: "charging_station", ...tags }))!;
    return [plugs, power_kw];
  };
  assert.deepEqual(station({ "socket:type1_combo": "2", "socket:type1_combo:output": "50 kW;150 kW", "socket:chademo": "1" }), ["CCS, CHAdeMO", 150]);
  assert.deepEqual(station({ "socket:type1": "yes", "socket:type1:output": "7,2kW", "socket:nacs": "no" }), ["J1772", 7.2]);
  assert.deepEqual(station({ "charging_station:output": "50000 W" }), [undefined, 50]);
  assert.deepEqual(station({ "charging_station:output": "240 V" }), [undefined, undefined]);
  assert.deepEqual(station({}), [undefined, undefined]);
});
