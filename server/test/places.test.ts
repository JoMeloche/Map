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
  assert.equal(readPlace(line("n1", { amenity: "bank" })), null);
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
