const HEADERS = { "user-agent": "map-server (road closure reader)", accept: "application/json" };

/** Reads a public feed. Nothing about any user is ever part of the request. */
export async function fetchJson(url: string): Promise<unknown> {
  const response = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(30_000) });
  if (!response.ok) throw new Error(`HTTP ${response.status}`);
  return response.json();
}

/** Plain text of a field. Ids come as numbers in some feeds, and some texts hold HTML line breaks. */
export function text(value: unknown): string {
  if (typeof value === "number") return String(value);
  if (typeof value !== "string") return "";
  return value.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
}

export function records(value: unknown): Record<string, unknown>[] {
  if (!Array.isArray(value)) throw new Error("unexpected feed format");
  return value.filter((v) => v !== null && typeof v === "object");
}
