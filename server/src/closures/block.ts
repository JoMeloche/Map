import { distance, decodePolyline, LineIndex, type Position } from "../geo.ts";
import { roadKeys } from "./match.ts";

export interface Edge {
  names: string[];
  line: Position[];
}

/** How far the published point may be from the block it describes. */
const FAR = 150;
/** The two sides of a divided street are closer together than this. */
const DIVIDED = 40;
/** At a wide crossing, the street can be broken by short pieces that carry no name or another one. */
const GAP = 40;

/**
 * Finds the part of `street` between two cross streets, near a point. Null unless both cross streets
 * meet the named street there: a guess could close a street that is open.
 */
export function findBlock(
  edges: Edge[],
  point: Position,
  street: string,
  from: string,
  to: string,
): Position[][] | null {
  const starts = nodes(named(edges, from));
  const ends = nodes(named(edges, to));
  let left = named(edges, street);
  // Some permits name the closed street as its own cross street, which says nothing.
  if ([...named(edges, from), ...named(edges, to)].some((e) => left.includes(e))) return null;
  const gaps = edges.filter((e) => !left.includes(e) && size(e.line) <= GAP);

  const first = shortest(left, gaps, starts, ends);
  if (!first) return null;
  const lines = join(first);
  const block = lines.map((l) => new LineIndex(l));
  if (!block.some((l) => l.near(point, FAR).length > 0)) return null;

  // The other side of a divided street.
  left = left.filter((e) => !first.some((s) => s.edge === e));
  const second = shortest(left, gaps, starts, ends);
  const other = second ? join(second) : [];
  const beside = other.flat().every((p) => block.some((l) => l.near(p, DIVIDED).length > 0));
  return beside ? [...lines, ...other] : lines;
}

/** Edges with exactly this name, or else with a comparable one. */
function named(edges: Edge[], name: string): Edge[] {
  const exact = edges.filter((e) => e.names.some((n) => plain(n) === plain(name)));
  if (exact.length) return exact;
  const keys = roadKeys(name);
  return edges.filter((e) => e.names.some((n) => roadKeys(n).some((k) => keys.includes(k))));
}

function plain(name: string): string {
  return name.toLowerCase().normalize("NFD").replace(/\p{M}/gu, "").replace(/[^a-z0-9]+/g, " ").trim();
}

const key = (p: Position) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`;

function nodes(edges: Edge[]): Set<string> {
  return new Set(edges.flatMap((e) => [key(e.line[0]!), key(e.line.at(-1)!)]));
}

interface Step {
  edge: Edge;
  line: Position[];
  gap: boolean;
}

function shortest(street: Edge[], gaps: Edge[], starts: Set<string>, ends: Set<string>): Step[] | null {
  const exits = new Map<string, Step[]>();
  for (const edge of [...street, ...gaps]) {
    for (const line of [edge.line, [...edge.line].reverse()]) {
      const at = key(line[0]!);
      exits.set(at, [...(exits.get(at) ?? []), { edge, line, gap: !street.includes(edge) }]);
    }
  }
  const onStreet = nodes(street);
  const open = [...starts].filter((n) => onStreet.has(n)).map((node) => ({ node, length: 0, path: [] as Step[] }));
  const done = new Set<string>();
  while (open.length) {
    open.sort((a, b) => a.length - b.length);
    const { node, length, path } = open.shift()!;
    if (done.has(node)) continue;
    done.add(node);
    if (path.some((p) => !p.gap) && ends.has(node) && onStreet.has(node)) return path;
    for (const step of exits.get(node) ?? []) {
      open.push({ node: key(step.line.at(-1)!), length: length + size(step.line) * (step.gap ? 5 : 1), path: [...path, step] });
    }
  }
  return null;
}

function size(line: Position[]): number {
  return line.slice(1).reduce((sum, p, i) => sum + distance(line[i]!, p), 0);
}

/** The street's own pieces. Gaps are left out, because they can belong to the street that crosses it. */
function join(path: Step[]): Position[][] {
  const lines: Position[][] = [];
  path.forEach((step, i) => {
    if (step.gap) return;
    if (i > 0 && !path[i - 1]!.gap) lines.at(-1)!.push(...step.line.slice(1));
    else lines.push([...step.line]);
  });
  return lines;
}

/** The streets around a point, from the routing engine's own map. */
export async function streetsNear(valhallaUrl: string, point: Position, street: string): Promise<Edge[]> {
  const edges = new Map<string, Edge>();
  const look = async (points: Position[]) => {
    const response = await fetch(`${valhallaUrl}/locate`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        locations: points.map(([lon, lat]) => ({ lat, lon, radius: 200 })),
        costing: "auto",
        verbose: true,
      }),
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) throw new Error(`locate answered ${response.status}`);
    for (const place of (await response.json()) as any[]) {
      for (const { edge_info: info } of place.edges ?? []) {
        // Each direction of a street is listed separately, with the same shape.
        edges.set(info.shape, { names: info.names ?? [], line: decodePolyline(info.shape, 6) });
      }
    }
  };
  await look([point]);
  // Look again from the two far ends of the street, because the point is often at one end of the block.
  const ends = named([...edges.values()], street).flatMap((e) => [e.line[0]!, e.line.at(-1)!]);
  if (ends.length) {
    const furthest = (from: Position) => ends.reduce((a, b) => (distance(from, b) > distance(from, a) ? b : a));
    const one = furthest(point);
    await look([one, furthest(one)]);
  }
  return [...edges.values()];
}
