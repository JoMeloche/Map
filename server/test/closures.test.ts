import assert from "node:assert/strict";
import { test } from "node:test";
import { closureOnRoute, roadKeys } from "../src/closures/match.ts";
import { findBlock } from "../src/closures/block.ts";
import { parseMontreal, permitTime } from "../src/closures/montreal.ts";
import { inPeriods, parseOttawa } from "../src/closures/ottawa.ts";
import { parseOntario } from "../src/closures/ontario511.ts";
import { parseWarnings, parseWorks, severity } from "../src/closures/quebec511.ts";
import { ClosureStore } from "../src/closures/store.ts";
import { localToIso } from "../src/closures/time.ts";
import { inSchedule, parseToronto } from "../src/closures/toronto.ts";
import { type Closure, type ClosureSource, makeClosure } from "../src/closures/types.ts";
import { LineIndex, type Position } from "../src/geo.ts";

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

test("reads Montreal's permits and what they do to each street", () => {
  const permit = {
    id: "p1",
    permit_permit_id: "OCC-1",
    duration_start_date: "2026-12-20T19:00:00Z",
    duration_end_date: "2026-12-31T18:59:59Z",
    reason_category: "Égouts et aqueducs - Excavation",
    duration_days_tue_active: "t",
    duration_days_tue_all_day_round: "f",
    duration_days_tue_start_time: "07:00",
    duration_days_tue_end_time: "17:00",
    load_date: "2026-12-22T00:03:38Z",
    longitude: "-73.5",
    latitude: "45.6",
  };
  const impact = { id_request: "p1", streetimpacttype: "Rue barrée", name: "rue Victoria  (P.-A.-T.)", fromname: "31e avenue", toname: "32e avenue" };
  const read = (change: object, now = NOW) =>
    parseMontreal({ result: { records: [permit] } }, { result: { records: [{ ...impact, ...change }] } }, now);
  const c = read({})[0]!.properties;
  assert.deepEqual([c.id, c.severity, c.cause, c.road], ["montreal:OCC-1", "closed", "construction", "rue Victoria"]);
  assert.equal(c.title, "rue Victoria, entre 31e avenue et 32e avenue");
  assert.equal(c.starts_at, "2026-12-21T05:00:00Z");
  assert.equal(c.ends_at, "2027-01-01T04:59:59Z");
  assert.equal(read({}, new Date("2026-12-23T01:00:00Z"))[0]!.properties.severity, "info"); // Tuesday 8 pm
  assert.equal(read({}, new Date("2026-12-23T17:00:00Z"))[0]!.properties.severity, "info"); // Wednesday
  assert.equal(read({ streetimpacttype: "Voie de circulation obstruée" })[0]!.properties.severity, "partial");
  assert.equal(read({ streetimpacttype: "Voie de stationnement obstruée" }).length, 0);
  assert.equal(read({ id_request: "other" }).length, 0);
  assert.throws(() => parseMontreal({ success: false }, { success: false }, NOW));
});

test("corrects Montreal's permit times", () => {
  assert.equal(permitTime("2026-07-02T20:00:00Z"), "2026-07-03T04:00:00Z");
  assert.equal(permitTime("2027-06-30T19:59:59Z"), "2027-07-01T03:59:59Z");
  assert.equal(permitTime("2027-01-01T04:59:59Z"), "2027-01-01T04:59:59Z");
});

test("reads Ontario events, and doesn't trust a repeating closure", () => {
  const base = { ID: 7, RoadwayName: "HWY 401", DirectionOfTravel: "Eastbound", Latitude: 43.7, Longitude: -79.5, IsFullClosure: true, StartDate: 1790000000, EventType: "roadwork" };
  assert.equal(parseOntario([base], NOW)[0]!.properties.severity, "closed");
  assert.equal(parseOntario([base], NOW)[0]!.properties.direction, "E");
  assert.equal(parseOntario([{ ...base, Recurrence: "Nightly" }], NOW)[0]!.properties.severity, "partial");
});

const ottawaEvent = (properties: object, geometry: object = { type: "MultiLineString", coordinates: [[[-75.72, 45.39], [-75.73, 45.38]]] }) => ({
  type: "Feature",
  geometry,
  properties: {
    id: 30401,
    status: "ACTIVE",
    eventType: "CONSTRUCTION",
    closureType: "ROAD_CLOSED",
    mainStreet: "Byron",
    headline: "(LRT) Byron W/B between Compton and Richardson",
    message: "Closed for construction.",
    updated: "2026-12-09 08:00:00",
    schedule: [{ startDateTime: "2026-12-09T06:00", endDateTime: "2027-09-01T00:00" }],
    ...properties,
  },
});

test("reads Ottawa's events", () => {
  const read = (properties: object) =>
    parseOttawa({ features: [ottawaEvent(properties)] }, NOW)[0]!.properties;
  const street = read({});
  assert.deepEqual(
    [street.id, street.severity, street.cause, street.road, street.direction],
    ["ottawa:30401", "closed", "construction", "Byron", "W"],
  );
  assert.equal(street.starts_at, "2026-12-09T11:00:00Z");
  assert.equal(street.ends_at, "2027-09-01T04:00:00Z");
  assert.equal(read({ closureType: "LANES_CLOSED" }).severity, "partial");
  assert.equal(read({ headline: "174 E/B Off-ramp at Blair", mainStreet: "174 E/B Off-ramp" }).severity, "partial");
  assert.equal(read({ headline: "Bank between Riverside W/B and Collins" }).direction, "unknown");
  assert.equal(read({ direction: "Eastbound", headline: "Highway 417 Eastbound" }).direction, "E");
  assert.equal(read({ schedule: undefined }).severity, "closed");
  // Noon is inside the first hours and outside the second.
  assert.equal(read({ message: "Closed, December 9 to 24 between 9:00am and 3:00pm." }).severity, "closed");
  assert.equal(read({ message: "Night closure between 8:00pm and 5:00am." }).severity, "info");
  assert.equal(parseOttawa({ features: [ottawaEvent({}, { type: "MultiLineString", coordinates: [] })] }, NOW).length, 0);
  assert.throws(() => parseOttawa({ error: "down" }, NOW));
});

test("follows the days and hours of an Ottawa event", () => {
  const nightly = [{ startDateTime: "2026-12-21T00:00", endDateTime: "2026-12-31T00:00", days: [2], hours: "20000500" }];
  const at = (iso: string) => inPeriods(nightly, new Date(iso));
  assert.equal(at("2026-12-22T17:00:00Z"), false); // Tuesday noon
  assert.equal(at("2026-12-23T02:00:00Z"), true); // Tuesday 9 pm
  assert.equal(at("2026-12-23T09:00:00Z"), true); // Wednesday 4 am, still Tuesday's night
  assert.equal(at("2026-12-24T02:00:00Z"), false); // Wednesday 9 pm
  assert.equal(inPeriods([{ startDateTime: "2026-12-23T00:00" }], NOW), false);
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

// Two avenues crossed by three streets, 100 m apart, with the point on the wrong avenue.
const X = 0.00128;
const Y = 0.0009;
const at = (x: number, y: number): Position => [-73.6 + x * X, 45.5 + y * Y];
const edge = (name: string, ...line: Position[]) => ({ names: name ? [name] : [], line });
const GRID = [0, 1].flatMap((y) => [
  ...[0, 1].map((x) => edge(y ? "Avenue Laval" : "Rue Drolet", at(x, y), at(x + 1, y))),
  ...["Rue Rachel Est", "Rue Marie-Anne Est", "Rue Napoléon"].map((name, x) => edge(name, at(x, y), at(x, y + 1))),
]);

test("finds a closed block by its street names, not by the nearest street", () => {
  const block = (street: string, from: string, to: string, point = at(0.5, 0)) =>
    findBlock(GRID, point, street, from, to);

  assert.deepEqual(block("avenue Laval", "rue Rachel Est", "rue Marie-Anne Est"), [[at(0, 1), at(1, 1)]]);
  assert.deepEqual(block("avenue Laval", "rue Napoléon", "rue Rachel Est"), [[at(2, 1), at(1, 1), at(0, 1)]]);
  // Nothing is guessed when a name is unknown, repeated, or far from the point.
  assert.equal(block("avenue Laval", "rue Rachel Est", "rue Roy Est"), null);
  assert.equal(block("avenue Laval", "rue Rachel Est", "avenue Laval"), null);
  assert.equal(block("avenue Laval", "rue Rachel Est", "rue Marie-Anne Est", at(5, 1)), null);
});

test("closes only the named block", () => {
  const lines = findBlock(GRID, at(0.5, 0), "avenue Laval", "rue Rachel Est", "rue Marie-Anne Est")!;
  const closure = makeClosure({ type: "MultiLineString", coordinates: lines }, {
    ...parseMontreal(
      { result: { records: [{ id: 1, longitude: -73.6, latitude: 45.5 }] } },
      { result: { records: [{ id_request: 1, streetimpacttype: "Rue barrée", name: "avenue Laval" }] } },
      NOW,
    )[0]!.properties,
  });
  const names = new Set(GRID.flatMap((e) => e.names.flatMap(roadKeys)));
  const hit = GRID.filter((e) => closureOnRoute(closure, new LineIndex(e.line), names).length > 0);
  assert.deepEqual(hit.map((e) => e.line), [[at(0, 1), at(1, 1)]]);
});

test("finds both sides of a divided street, and leaves out the crossing between them", () => {
  const side = (y: number) => [
    edge("Boulevard Viau", at(0, y), at(0.4, y)),
    edge("", at(0.4, y), at(0.5, y)),
    edge("Boulevard Viau", at(0.5, y), at(1, y)),
  ];
  const cross = [0, 1].flatMap((x) => [edge(x ? "Rue B" : "Rue A", at(x, 0), at(x, 0.15))]);
  const lines = findBlock([...side(0), ...side(0.15), ...cross], at(0.5, 0), "boulevard Viau", "rue A", "rue B")!;
  assert.equal(lines.length, 4);
  assert.ok(lines.every((l) => l[0]![1] === l[1]![1]));
});
