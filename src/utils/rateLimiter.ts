export class RateLimiter {
  private buckets = new Map<string, number[]>();
  private maxRequests: number;
  private windowMs: number;

  constructor(maxRequests = 5, windowMs = 1000) {
    this.maxRequests = maxRequests;
    this.windowMs = windowMs;
  }

  async acquire(key: string): Promise<void> {
    const now = Date.now();
    const timestamps = (this.buckets.get(key) ?? []).filter((t) => now - t < this.windowMs);

    if (timestamps.length >= this.maxRequests) {
      const wait = this.windowMs - (now - timestamps[0]!);
      await new Promise((r) => setTimeout(r, wait));
      return this.acquire(key);
    }

    timestamps.push(now);
    this.buckets.set(key, timestamps);
  }

  reset(key: string): void {
    this.buckets.delete(key);
  }
}
