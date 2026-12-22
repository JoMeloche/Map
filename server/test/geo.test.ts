import assert from "node:assert/strict";
import { test } from "node:test";
import { angleBetween, bearing, decodePolyline, distance, LineIndex, sampleLine } from "../src/geo.ts";

test("decodes the reference polyline", () => {
  assert.deepEqual(decodePolyline("_p~iF~ps|U_ulLnnqC_mqNvxq`@", 5), [
    [-120.2, 38.5],
    [-120.95, 40.7],
    [-126.453, 43.252],
  ]);
});

test("measures distances and bearings", () => {
  assert.ok(Math.abs(distance([-79.38, 43.65], [-73.57, 45.5]) - 504_000) < 5000);
  assert.ok(Math.abs(bearing([-76.5, 44.2], [-76.4, 44.2]) - 90) < 0.1);
  assert.equal(angleBetween(350, 10), 20);
});

test("samples a line without its ends", () => {
  const samples = sampleLine([[-76.5, 44.2], [-76.4975, 44.2]], 25, 15); // about 200 m
  assert.ok(samples.length >= 6);
  for (const s of samples) {
    assert.ok(s.at[0] > -76.49985 && s.at[0] < -76.49765);
    assert.ok(Math.abs(s.bearing! - 90) < 0.1);
  }
  assert.equal(sampleLine([[-76.5, 44.2], [-76.4999, 44.2]], 25, 15).length, 1);
});

test("finds the nearest part of a long straight line", () => {
  const index = new LineIndex([[-76.6, 44.2], [-76.4, 44.2]]);
  const [hit] = index.near([-76.5, 44.2001], 20);
  assert.ok(hit && Math.abs(hit.distance - 11.1) < 0.5);
  assert.equal(index.near([-76.5, 44.201], 20).length, 0);
});
