import { createHash } from "node:crypto";
import { type Closure, type ClosureSource, isCurrent } from "./types.ts";

/** Closures older than this are dropped rather than shown as if they still applied. */
const KEEP_STALE_MS = 6 * 3600_000;

interface State {
  closures: Closure[];
  updatedAt: Date | null;
  failed: boolean;
}

export interface ClosureFile {
  body: string;
  etag: string;
}

/** Holds the latest closures from every source in memory and refreshes them on a schedule. */
export class ClosureStore {
  private readonly sources: ClosureSource[];
  private readonly states = new Map<string, State>();
  private readonly now: () => Date;
  private readonly log: (message: string) => void;
  private timer: NodeJS.Timeout | undefined;
  private file: ClosureFile;

  constructor(
    sources: ClosureSource[],
    options: { now?: () => Date; log?: (message: string) => void } = {},
  ) {
    this.sources = sources;
    this.now = options.now ?? (() => new Date());
    this.log = options.log ?? (() => {});
    for (const s of sources) this.states.set(s.id, { closures: [], updatedAt: null, failed: false });
    this.file = this.render();
  }

  start(seconds: number): void {
    const run = async () => {
      await this.refresh();
      this.timer = setTimeout(run, seconds * 1000);
      this.timer.unref();
    };
    void run();
  }

  stop(): void {
    clearTimeout(this.timer);
  }

  async refresh(): Promise<void> {
    const now = this.now();
    await Promise.all(
      this.sources.filter((s) => s.enabled).map(async (source) => {
        const state = this.states.get(source.id)!;
        try {
          const closures = await source.load(now);
          state.closures = uniqueIds(closures);
          state.updatedAt = now;
          state.failed = false;
        } catch (error) {
          state.failed = true;
          this.log(`closures: ${source.id} failed: ${describe(error)}`);
          if (state.updatedAt && now.getTime() - state.updatedAt.getTime() > KEEP_STALE_MS) {
            state.closures = [];
          }
        }
      }),
    );
    this.file = this.render();
  }

  current(): Closure[] {
    const now = this.now();
    return [...this.states.values()].flatMap((s) => s.closures.filter((c) => isCurrent(c, now)));
  }

  /** Oldest successful refresh among the sources in use, so clients never overstate freshness. */
  updatedAt(): string | null {
    const times = this.sources
      .filter((s) => s.enabled)
      .map((s) => this.states.get(s.id)!.updatedAt)
      .filter((t) => t !== null);
    return times.length ? iso(new Date(Math.min(...times.map((t) => t.getTime())))) : null;
  }

  health(): "ok" | "degraded" | "down" {
    const used = this.sources.filter((s) => s.enabled).map((s) => this.states.get(s.id)!);
    const good = used.filter((s) => s.updatedAt && !s.failed).length;
    return good === used.length ? "ok" : good > 0 ? "degraded" : "down";
  }

  geojson(): ClosureFile {
    return this.file;
  }

  private render(): ClosureFile {
    const sources = this.sources.map((s) => {
      const state = this.states.get(s.id)!;
      return {
        id: s.id,
        name: s.name,
        attribution: s.attribution,
        url: s.url,
        updated_at: state.updatedAt ? iso(state.updatedAt) : null,
        status: !s.enabled ? "disabled" : state.failed || !state.updatedAt ? "stale" : "ok",
      };
    });
    const body = JSON.stringify({
      type: "FeatureCollection",
      updated_at: this.updatedAt(),
      sources,
      features: this.current(),
    });
    return { body, etag: `"${createHash("sha256").update(body).digest("base64url").slice(0, 22)}"` };
  }
}

/** Some feeds repeat an id for each stretch of one closure. */
function uniqueIds(closures: Closure[]): Closure[] {
  const seen = new Map<string, number>();
  return closures.map((c) => {
    const count = (seen.get(c.id) ?? 0) + 1;
    seen.set(c.id, count);
    if (count === 1) return c;
    const id = `${c.id}-${count}`;
    return { ...c, id, properties: { ...c.properties, id } };
  });
}

function iso(date: Date): string {
  return date.toISOString().replace(/\.\d{3}Z$/, "Z");
}

function describe(error: unknown): string {
  // The address can hold an API key, so only the reason is logged.
  return error instanceof Error ? error.message.replace(/https?:\S+/g, "[url]") : "unknown error";
}
