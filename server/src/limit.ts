/** Counts requests per client and minute. Addresses stay in memory and are forgotten every minute. */
export class RateLimit {
  private readonly counts = new Map<string, number>();
  private minute = 0;
  private readonly most: number;

  constructor(most: number) {
    this.most = most;
  }

  /** Seconds to wait, or 0 when the request may go ahead. */
  hit(client: string, now = Date.now()): number {
    const minute = Math.floor(now / 60_000);
    if (minute !== this.minute) {
      this.counts.clear();
      this.minute = minute;
    }
    const count = (this.counts.get(client) ?? 0) + 1;
    this.counts.set(client, count);
    return count > this.most ? Math.ceil(((minute + 1) * 60_000 - now) / 1000) : 0;
  }
}
