import { createHash } from "node:crypto";
import { type Closure, type ClosureSource, isCurrent } from "./types.ts";

interface Feature {
  id: string;
  properties: { id: string };
}

export interface FeedSource<F> {
  id: string;
  name: string;
  attribution: string;
  url: string;
  /** False when the source can't run, for example without its API key. */
  enabled: boolean;
  load(now: Date): Promise<F[]>;
}

export interface StoreOptions {
  now?: () => Date;
  log?: (message: string) => void;
}

interface State<F> {
  features: F[];
  updatedAt: Date | null;
  failed: boolean;
}

export interface FeedFile {
  body: string;
  etag: string;
}

/** Holds the latest data from every source in memory and refreshes it on a schedule. */
export class FeedStore<F extends Feature> {
  private readonly label: string;
  private readonly keepStaleMs: number;
  private readonly sources: FeedSource<F>[];
  private readonly states = new Map<string, State<F>>();
  private readonly now: () => Date;
  private readonly log: (message: string) => void;
  private timer: NodeJS.Timeout | undefined;
  private file: FeedFile;

  /** Data older than `keepStaleMs` is dropped rather than shown as if it still applied. */
  constructor(label: string, sources: FeedSource<F>[], keepStaleMs: number, options: StoreOptions = {}) {
    this.label = label;
    this.keepStaleMs = keepStaleMs;
    this.sources = sources;
    this.now = options.now ?? (() => new Date());
    this.log = options.log ?? (() => {});
    for (const s of sources) this.states.set(s.id, { features: [], updatedAt: null, failed: false });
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
          state.features = uniqueIds(await source.load(now));
          state.updatedAt = now;
          state.failed = false;
        } catch (error) {
          state.failed = true;
          this.log(`${this.label}: ${source.id} failed: ${describe(error)}`);
          if (state.updatedAt && now.getTime() - state.updatedAt.getTime() > this.keepStaleMs) {
            state.features = [];
          }
        }
      }),
    );
    this.file = this.render();
  }

  current(): F[] {
    const now = this.now();
    return [...this.states.values()].flatMap((s) => s.features.filter((f) => this.applies(f, now)));
  }

  protected applies(_feature: F, _now: Date): boolean {
    return true;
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

  geojson(): FeedFile {
    return this.file;
  }

  private render(): FeedFile {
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

export class ClosureStore extends FeedStore<Closure> {
  constructor(sources: ClosureSource[], options?: StoreOptions) {
    super("closures", sources, 6 * 3600_000, options);
  }

  protected override applies(closure: Closure, now: Date): boolean {
    return isCurrent(closure, now);
  }
}

/** Some feeds repeat an id for each stretch of one closure. */
function uniqueIds<F extends Feature>(features: F[]): F[] {
  const seen = new Map<string, number>();
  return features.map((c) => {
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
