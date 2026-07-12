export class Cache<T> {
  private store = new Map<string, { value: T; expires: number }>();
  private defaultTtl: number;

  constructor(defaultTtlMs = 300_000) {
    this.defaultTtl = defaultTtlMs;
  }

  set(key: string, value: T, ttlMs?: number): void {
    this.store.set(key, { value, expires: Date.now() + (ttlMs ?? this.defaultTtl) });
  }

  get(key: string): T | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (Date.now() > entry.expires) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  delete(key: string): void {
    this.store.delete(key);
  }

  clear(): void {
    this.store.clear();
  }

  size(): number {
    return this.store.size;
  }

  // Evict the expired ones before they haunt us at 3am
  prune(): void {
    const now = Date.now();
    for (const [key, entry] of this.store) {
      if (now > entry.expires) this.store.delete(key);
    }
  }
}
