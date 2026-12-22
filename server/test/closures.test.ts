import assert from "node:assert/strict";
import { test } from "node:test";
import { roadKeys } from "../src/closures/match.ts";
import { parseMontreal } from "../src/closures/montreal.ts";
import { parseOntario } from "../src/closures/ontario511.ts";
import { parseWarnings, parseWorks, severity } from "../src/closures/quebec511.ts";
import { ClosureStore } from "../src/closures/store.ts";
import { localToIso } from "../src/closures/time.ts";
import { inSchedule, parseToronto } from "../src/closures/toronto.ts";
import type { Closure, ClosureSource } from "../src/closures/types.ts";

const NOW = new Date("2026-12-22T17:00:00Z"); // Tuesday noon in Toronto

test("reads local times in winter and summer", () => {
  assert.equal(localToIso("2026/12/14 05:00:00"), "2026-12-14T10:00:00Z");
  assert.equal(localToIso("2026-07-01T05:00:00"), "2026-07-01T09:00:00Z");
  assert.equal(localToIso("2026-12-14T05:00:00-05:00"), "2026-12-14T10:00:00Z");
  assert.equal(localToIso(""), null);
});

test("reads how bad a Quebec disruption is", () => {
  for (const t of ["Route fermée", "Fermeture complète", "Pont fermé", "Fermeture complète, en tout temps", "Autoroute fermée", "À Wentworth-Nord, pont fermé au-dessus du lac"]) {
    assert.equal(severity(t), "closed", t);
  }
  for (const t of [
    "Fermeture de 1 voie sur 3 en tout temps",
    "Accès fermé",
    "Bretelle fermée",
    "Circulation en alternance",
    "Chaussée fermée en direction SUD et circulation à contresens sur la chaussée opposée en tout temps",
    "Fermeture complète la nuit",
    "Fermeture complète de 22 h à 5 h",
  ]) {
    assert.equal(severity(t), "partial", t);
  }
});

const line = { type: "LineString", coordinates: [[-73.52, 45.59], [-73.51, 45.58]] };

test("reads Quebec road works and warnings", () => {
  const [work] = parseWorks(
    {
      features: [{
        geometry: line,
        properties: {
          identifiant: "149555",
          routeAutoroute: "25",
          debut: "2026/12/14 05:00:00",
          fin: "2027/08/02 05:00:00",
          miseAJour: "2026/12/14 09:35:00",
          identificationDesTravaux: "Réfection des structures",
          entrave: "Fermeture de 1 voie sur 3 en tout temps",
          localisation: "Entre Longueuil et Montréal",
          direction: "Sud et nord",
        },
      }],
    },
    NOW,
  );
  assert.equal(work!.id, "quebec511:149555");
  assert.equal(work!.properties.road, "A-25");
  assert.equal(work!.properties.direction, "both");
  assert.equal(work!.properties.ends_at, "2027-08-02T09:00:00Z");

  const [warning] = parseWarnings(
    { features: [{ geometry: line, properties: { identifiant: 9, entrave: "Route<br/>fermée", cause: "Inondation", numeroRoute: "138", direction: "OUEST" } }] },
    NOW,
  );
  assert.equal(warning!.id, "quebec511:e9");
  assert.deepEqual(
    [warning!.properties.severity, warning!.properties.cause, warning!.properties.road, warning!.properties.direction],
    ["closed", "weather", "Route 138", "W"],
  );
});

const torontoRow = {
  id: "Tor-1",
  road: "Victoria Park Ave",
  name: "Victoria Park Ave from St Clair Ave E",
  latitude: "43.709280",
  longitude: "-79.296190",
  type: "ROAD_CLOSED",
  planned: 1,
  expired: 0,
  startTime: "1792846800000",
  endTime: null,
  directionsAffected: "BOTH_DIRECTIONS",
  scheduleTuesday: "09:00-16:00",
  geoPolyline: "[-79.296190,43.709280],[-79.296270,43.709470]",
};

test("closes a Toronto street only during its hours", () => {
  const at = (iso: string) => parseToronto({ Closure: [torontoRow] }, new Date(iso))[0]!.properties.severity;
  assert.equal(at("2026-12-22T17:00:00Z"), "closed");
  assert.equal(at("2026-12-22T23:00:00Z"), "info");
  assert.equal(at("2026-12-23T17:00:00Z"), "info");
  assert.equal(inSchedule({ scheduleEveryday: "22:00-05:00" }, new Date("2026-12-22T08:00:00Z")), true);
  assert.equal(inSchedule({ scheduleEveryday: "22:00-05:00" }, NOW), false);
  assert.equal(inSchedule({}, NOW), true);
});

test("closes a Toronto street when only the note says so", () => {
  const severity = (description: string, workPeriod = "Continuous") =>
    parseToronto(
      { Closure: [{ ...torontoRow, type: "CONSTRUCTION", scheduleTuesday: null, workPeriod, description: `Toronto-TMC: ${description}` }] },
      NOW,
    )[0]!.properties.severity;
  for (const note of [
    "Full closure to vehicles for the Ontario Line subway construction. Pedestrian access is maintained.",
    "Full closure of Simcoe St. for bollard removal, curb cutting, and line painting. Pedestrian sidewalk to remain open on eastern side of Simcoe. Northbound bicycle lane open.",
    "Road closed for repairs to blown cables. Emergency vehicle access available.",
  ]) assert.equal(severity(note), "closed", note);
  for (const note of [
    "Road closure to facilitate sidewalk repairs. Specifically, we require the closure of one northbound lane on Coxwell and the east sidewalk.",
    "Full closure of one of the sidewalk is to be closed at a time daily.",
    "the eastbound curb lane on Eastern Avenue will be closed to facilitate construction",
    "***ROLLING CLOSURE*** Mobile Operation",
  ]) assert.equal(severity(note), "partial", note);
  assert.equal(severity("Investigation requires full closure of the road. Nightly, 9:00pm to 5:00am.", "Activity Schedule"), "partial");
  assert.equal(severity("Full closure of the road. Nightly, 9:00pm to 5:00am.", "Activity Schedule"), "partial");
});

test("reads Montreal's CIFS feed", () => {
  const [c] = parseMontreal(
    { incidents: [{ id: "a1", type: "ROAD_CLOSED", subtype: "ROAD_CLOSED_CONSTRUCTION", street: "Rue Sherbrooke O", polyline: "45.50 -73.57 45.51 -73.58", starttime: "2026-12-01T00:00:00-05:00", direction: "BOTH_DIRECTIONS" }] },
    NOW,
  );
  assert.deepEqual(c!.geometry, { type: "LineString", coordinates: [[-73.57, 45.5], [-73.58, 45.51]] });
  assert.equal(c!.properties.severity, "closed");
  assert.equal(c!.properties.starts_at, "2026-12-01T05:00:00Z");
});

test("reads Ontario events, and doesn't trust a repeating closure", () => {
  const base = { ID: 7, RoadwayName: "HWY 401", DirectionOfTravel: "Eastbound", Latitude: 43.7, Longitude: -79.5, IsFullClosure: true, StartDate: 1790000000, EventType: "roadwork" };
  assert.equal(parseOntario([base], NOW)[0]!.properties.severity, "closed");
  assert.equal(parseOntario([base], NOW)[0]!.properties.direction, "E");
  assert.equal(parseOntario([{ ...base, Recurrence: "Nightly" }], NOW)[0]!.properties.severity, "partial");
});

test("compares road names across languages and feeds", () => {
  const same = (a: string, b: string) => roadKeys(a).some((k) => roadKeys(b).includes(k));
  assert.ok(same("HWY 401", "ON 401"));
  assert.ok(same("Autoroute 40 Est", "A-40"));
  assert.ok(same("Rue Sherbrooke Ouest", "Sherbrooke St W"));
  assert.ok(same("QEW", "QEW"));
  assert.ok(!same("Main Street", "North Street"));
});

test("keeps old closures when a feed fails, and says so", async () => {
  let fail = false;
  let now = NOW;
  const closure = parseToronto({ Closure: [{ ...torontoRow, scheduleTuesday: null }] }, NOW)[0]!;
  const source: ClosureSource = {
    id: "toronto", name: "", attribution: "", url: "", enabled: true,
    load: async (): Promise<Closure[]> => {
      if (fail) throw new Error("HTTP 500 https://x/?key=secret");
      return [closure, closure];
    },
  };
  const logs: string[] = [];
  const store = new ClosureStore([source], { now: () => now, log: (m) => logs.push(m) });
  assert.equal(store.health(), "down");
  await store.refresh();
  assert.deepEqual(store.current().map((c) => c.id), ["toronto:Tor-1", "toronto:Tor-1-2"]);
  const first = store.geojson().etag;

  fail = true;
  await store.refresh();
  assert.equal(store.current().length, 2);
  assert.notEqual(store.geojson().etag, first);
  assert.equal(JSON.parse(store.geojson().body).sources[0].status, "stale");
  assert.ok(!logs.join().includes("secret"));

  now = new Date(NOW.getTime() + 7 * 3600_000);
  await store.refresh();
  assert.equal(store.current().length, 0);
});
