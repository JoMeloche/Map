#!/usr/bin/env python3
"""A stand-in for the real server, for the app's tests and for working on the app without the real one.

It follows docs/api.md with made-up data in downtown Toronto and needs only Python:

    python3 ios/TestServer/server.py [port]

Its map style also names a host that isn't ours, so that a test can check that the app refuses to contact it.
"""

import json
import math
import sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

NOW = "2026-12-22T12:10:00Z"
PLACES = [
    ("N1", "Toronto City Hall", "100 Queen Street West, Toronto, Ontario", 43.6534, -79.3841),
    ("N2", "St. Lawrence Market", "93 Front Street East, Toronto, Ontario", 43.6487, -79.3716),
]


def metres(a, b):
    middle = math.radians((a[0] + b[0]) / 2)
    return math.hypot((b[0] - a[0]) * 111195, (b[1] - a[1]) * 111195 * math.cos(middle))


def polyline(points):
    """Google's polyline encoding with six decimals, as Valhalla uses."""
    text, last = "", (0, 0)
    for point in points:
        point = tuple(round(value * 1e6) for value in point)
        for value, previous in zip(point, last):
            delta = (value - previous) << 1
            delta = ~delta if value < previous else delta
            while delta >= 0x20:
                text += chr((0x20 | (delta & 0x1F)) + 63)
                delta >>= 5
            text += chr(delta + 63)
        last = point
    return text


def leg(a, b, pieces=20):
    return [(a[0] + (b[0] - a[0]) * i / pieces, a[1] + (b[1] - a[1]) * i / pieces) for i in range(pieces + 1)]


def route(start, end, corner, roads, turn):
    """Two straight streets with one turn."""
    first, second = leg(start, corner), leg(corner, end)
    banner = lambda text, kind, modifier: {
        "text": text, "type": kind, "modifier": modifier, "components": [{"text": text, "type": "text"}]}

    def step(points, road, kind, modifier, instruction, upcoming):
        distance = metres(points[0], points[-1])
        voice = lambda text, at: {
            "announcement": text, "ssmlAnnouncement": f"<speak>{text}</speak>", "distanceAlongGeometry": at}
        return {
            "distance": distance, "duration": distance / 10, "weight": distance / 10, "name": road, "mode": "driving",
            "driving_side": "right", "geometry": polyline(points),
            "maneuver": {"type": kind, "modifier": modifier, "instruction": instruction, "bearing_before": 0,
                         "bearing_after": 0, "location": [points[0][1], points[0][0]]},
            "intersections": [{"location": [points[0][1], points[0][0]], "bearings": [0], "entry": [True], "out": 0}],
            "bannerInstructions": [{"distanceAlongGeometry": distance, "primary": upcoming}] if upcoming else [],
            "voiceInstructions": [voice(instruction, distance), voice(upcoming["text"], 100)] if upcoming else [],
        }

    steps = [
        step(first, roads[0], "depart", "straight", f"Drive on {roads[0]}.",
             banner(f"Turn {turn} onto {roads[1]}.", "turn", turn)),
        step(second, roads[1], "turn", turn, f"Turn {turn} onto {roads[1]}.",
             banner("You have arrived at your destination.", "arrive", "straight")),
        step([end, end], roads[1], "arrive", "straight", "You have arrived at your destination.", None),
    ]
    distance = sum(step["distance"] for step in steps)
    totals = {"distance": distance, "duration": distance / 10, "weight": distance / 10}
    return {**totals, "weight_name": "auto", "geometry": polyline(first + second[1:]),
            "legs": [{**totals, "annotation": {
                "maxspeed": [{"speed": 40, "unit": "km/h"}] * (len(first) + len(second) - 2)}, "summary": roads[0], "steps": steps, "via_waypoints": []}]}


def route_response(request):
    points = [(place["lat"], place["lon"]) for place in request["locations"]]
    start, end = points[0], points[-1]
    side = "left" if end[1] < start[1] else "right"
    routes = [route(start, end, (end[0], start[1]), ("Bay Street", "Queen Street West"), side)]
    # Only the first route has a camera, just before its end.
    routes[0]["cameras"] = [{
        "id": "toronto:1", "kind": "red_light", "name": "Queen Street West at Bay Street",
        "distance": round(routes[0]["distance"]) - 10, "location": [end[1], end[0]]}]
    if request.get("alternates"):
        other = "right" if side == "left" else "left"
        routes.append(route(start, end, (start[0], end[1]), ("Front Street West", "University Avenue"), other))
        routes[1]["cameras"] = []
    return {
        "code": "Ok", "routes": routes,
        "waypoints": [{"distance": 0, "name": "", "location": [lon, lat]} for lat, lon in (start, end)],
        "closures": {"avoided": ["toronto:closed"], "remaining": [], "updated_at": NOW},
    }


def closure(id, severity, road, title, line):
    return {
        "type": "Feature", "id": id, "geometry": {"type": "LineString", "coordinates": line},
        "properties": {"id": id, "source": "toronto", "severity": severity, "cause": "construction", "road": road,
                       "direction": "both", "title": title, "description": "Made-up closure for tests",
                       "starts_at": None, "ends_at": None, "updated_at": NOW},
    }


CLOSURES = {
    "type": "FeatureCollection", "updated_at": NOW,
    "sources": [{"id": "toronto", "name": "City of Toronto", "attribution": "Test data", "url": None,
                 "updated_at": NOW, "status": "ok"}],
    "features": [
        closure("toronto:partial", "partial", "Bay Street", "Watermain work",
                [[-79.3806, 43.6490], [-79.3806, 43.6502]]),
        closure("toronto:closed", "closed", "York Street", "Crane work", [[-79.3835, 43.6470], [-79.3840, 43.6485]]),
    ],
}


MARKERS = [
    ("grocery", 43.6470, -79.3790, {"name": "Test Grocery"}), ("restaurant", 43.6465, -79.3822, {}),
    ("gas", 43.6440, -79.3820, {"name": "Test Gas"}),
    ("ev_charging", 43.6453, -79.3786, {"name": "Test Charger", "plugs": "CCS, CHAdeMO", "power_kw": 150}),
]
# The second one stands on the street from the start position to the charger. The route has to stay visible.
BUILDINGS = [(43.6462, -79.3798, 40), (43.6453, -79.3796, 25), (43.6445, -79.3790, 90), (43.6447, -79.3815, 15)]
STYLES = {name + mode: colors for name, mode, colors in [
    ("", "light", ("#eef0ea", "#ffffff")), ("", "dark", ("#22262b", "#3a4048")),
    ("sunset-", "light", ("#fbe6dc", "#ffffff")), ("sunset-", "dark", ("#241238", "#4d2f66")),
    ("circuit-", "light", ("#d9dcdd", "#ffffff")), ("circuit-", "dark", ("#0c1013", "#303a41")),
]}


def towers():
    """The 3D buildings of the real server's Sunset Coast, with the same expressions."""
    height = ["coalesce", ["get", "height"], 0]
    grow = lambda to: ["interpolate", ["linear"], ["zoom"], 14, 0, 14.6, to]
    colors = ["#c9b8d8", "#f0b6c4", "#a9c8dc"]
    return {
        "id": "buildings_3d", "type": "fill-extrusion", "source": "buildings", "minzoom": 14,
        "filter": ["all", ["in", ["get", "kind"], ["literal", ["building", "building_part"]]], [">=", height, 12]],
        "paint": {
            "fill-extrusion-color": ["case", ["<", height, 20], "#dddddd", ["to-color", [
                "at", ["%", ["round", ["/", height, 5]], len(colors)], ["literal", colors]]]],
            "fill-extrusion-height": grow(height),
            "fill-extrusion-base": grow(["coalesce", ["get", "min_height"], 0]),
            "fill-extrusion-opacity": 0.9,
        },
    }


def building(lat, lon, height):
    south, north, west, east = lat - 0.0002, lat + 0.0002, lon - 0.0003, lon + 0.0003
    return {"type": "Feature", "properties": {"kind": "building", "height": height}, "geometry": {
        "type": "Polygon",
        "coordinates": [[[west, south], [east, south], [east, north], [west, north], [west, south]]]}}


def style(name):
    land, street = STYLES[name]
    streets = [[[-79.41 + i * 0.003, 43.63], [-79.41 + i * 0.003, 43.67]] for i in range(20)]
    streets += [[[-79.41, 43.63 + i * 0.0025], [-79.35, 43.63 + i * 0.0025]] for i in range(17)]
    return {
        "version": 8, "name": "Test",
        "sources": {
            "streets": {"type": "geojson", "data": {
                "type": "Feature", "properties": {}, "geometry": {"type": "MultiLineString", "coordinates": streets}}},
            "foreign": {"type": "vector", "tiles": ["https://tiles.example.com/{z}/{x}/{y}.mvt"], "maxzoom": 14},
            "buildings": {"type": "geojson", "data": {
                "type": "FeatureCollection", "features": [building(*place) for place in BUILDINGS]}},
            "markers": {"type": "geojson", "data": {"type": "FeatureCollection", "features": [
                {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
                 "properties": {"id": "N-" + kind, "kind": kind, **more}}
                for kind, lat, lon, more in MARKERS]}},
        },
        "layers": [
            {"id": "land", "type": "background", "paint": {"background-color": land}},
            *([towers()] if name.startswith("sunset") else []),
            {"id": "foreign", "type": "line", "source": "foreign", "source-layer": "roads"},
            {"id": "streets", "type": "line", "source": "streets",
             "paint": {"line-color": street, "line-width": 6}},
            # The real ones are pictures with a name. These are dots in the same layers.
            *({"id": "marker-" + kind, "type": "circle", "source": "markers", "filter": ["==", ["get", "kind"], kind],
               "layout": {"visibility": "none"}, "paint": {"circle-color": "#b0417a", "circle-radius": 9}}
              for kind, *_ in MARKERS),
        ],
    }


class Handler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def do_GET(self):
        path = self.path.split("?")[0]
        if path == "/api/health":
            self.answer({"status": "ok", "parts": {}})
        elif path == "/api/closures":
            if self.headers.get("If-None-Match") == '"1"':
                self.answer(None, 304)
            else:
                self.answer(CLOSURES)
        elif path == "/api/cameras":
            self.answer({"type": "FeatureCollection", "updated_at": NOW, "sources": CLOSURES["sources"], "features": []})
        elif path.startswith("/map/style/") and path[11:-5] in STYLES:
            self.answer(style(path[11:-5]))
        else:
            self.fail(404, "not_found")

    def do_POST(self):
        body = json.loads(self.rfile.read(int(self.headers["Content-Length"])))
        if self.path == "/api/route":
            self.answer(route_response(body))
        elif self.path == "/api/search":
            words = body["q"].lower()
            self.answer(features([place for place in PLACES if words in place[1].lower()]))
        elif self.path == "/api/reverse":
            self.answer(features([min(PLACES, key=lambda p: metres(p[3:], (body["lat"], body["lon"])))]))
        else:
            self.fail(404, "not_found")

    def fail(self, status, code):
        self.answer({"error": {"code": code, "message": code}}, status)

    def answer(self, value, status=200):
        data = b"" if value is None else json.dumps(value).encode()
        self.send_response(status)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("ETag", '"1"')
        self.end_headers()
        self.wfile.write(data)


def features(places):
    return {"type": "FeatureCollection", "features": [
        {"type": "Feature", "geometry": {"type": "Point", "coordinates": [lon, lat]},
         "properties": {"id": id, "name": name, "label": label, "kind": "place"}}
        for id, name, label, lat, lon in places]}


if __name__ == "__main__":
    ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1]) if len(sys.argv) > 1 else 8080), Handler).serve_forever()
