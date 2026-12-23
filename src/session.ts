/**
 * A generic per-key store with a sliding TTL: touching a key refreshes it,
 * and anything untouched for `ttlMs` falls out on the next read. Used for
 * two different things in the conversation engine — short-lived flow state
 * (did the user abandon this exchange) and the long-lived "when did this
 * sender last write to us" needed for the 24-hour session window — so `now`
 * is always passed in explicitly instead of read from the clock, which
 * keeps both callers' tests deterministic.
 */
export type SessionEntry<S> = { state: S; touchedAt: number };

export class SessionStore<S> {
  private readonly sessions = new Map<string, SessionEntry<S>>();

  constructor(private readonly ttlMs: number) {}

  get(key: string, fallback: S, now: number = Date.now()): S {
    this.sweep(now);
    return this.sessions.get(key)?.state ?? fallback;
  }

  getEntry(key: string, now: number = Date.now()): SessionEntry<S> | undefined {
    this.sweep(now);
    return this.sessions.get(key);
  }

  set(key: string, state: S, now: number = Date.now()): void {
    this.sessions.set(key, { state, touchedAt: now });
  }

  size(now: number = Date.now()): number {
    this.sweep(now);
    return this.sessions.size;
  }

  private sweep(now: number): void {
    const cutoff = now - this.ttlMs;
    for (const [key, entry] of this.sessions) {
      if (entry.touchedAt < cutoff) {
        this.sessions.delete(key);
      }
    }
  }
}
