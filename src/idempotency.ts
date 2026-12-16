/**
 * Meta retries a webhook POST whenever it doesn't get a fast 200, and a
 * retry carries the exact same wamid. Without this, "answer in under five
 * seconds" and "a customer message means a customer message" fight each
 * other: a slow downstream (or a blip that makes Meta retry) turns into a
 * duplicate reply. Dedup by id, with a TTL so the set doesn't grow forever.
 */
export class IdempotencyStore {
  private readonly seenAt = new Map<string, number>();

  constructor(private readonly ttlMs: number = 10 * 60 * 1000) {}

  /** Returns true the first time an id is seen, false on every repeat within the TTL. */
  markIfNew(id: string): boolean {
    this.sweep();
    if (this.seenAt.has(id)) {
      return false;
    }
    this.seenAt.set(id, Date.now());
    return true;
  }

  size(): number {
    return this.seenAt.size;
  }

  private sweep(): void {
    const cutoff = Date.now() - this.ttlMs;
    for (const [id, seenAt] of this.seenAt) {
      if (seenAt < cutoff) {
        this.seenAt.delete(id);
      }
    }
  }
}
