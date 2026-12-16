import { describe, expect, it, vi } from "vitest";
import { IdempotencyStore } from "../src/idempotency.js";

describe("IdempotencyStore", () => {
  it("returns true the first time an id is seen", () => {
    const store = new IdempotencyStore();
    expect(store.markIfNew("wamid.A")).toBe(true);
  });

  it("returns false for a repeat of the same id, as happens on a Meta retry", () => {
    const store = new IdempotencyStore();
    store.markIfNew("wamid.A");
    expect(store.markIfNew("wamid.A")).toBe(false);
    expect(store.markIfNew("wamid.A")).toBe(false);
  });

  it("treats different ids independently", () => {
    const store = new IdempotencyStore();
    expect(store.markIfNew("wamid.A")).toBe(true);
    expect(store.markIfNew("wamid.B")).toBe(true);
    expect(store.size()).toBe(2);
  });

  it("forgets an id once its TTL has passed, so memory doesn't grow forever", () => {
    vi.useFakeTimers();
    const store = new IdempotencyStore(1000);
    store.markIfNew("wamid.A");
    vi.advanceTimersByTime(1500);
    expect(store.markIfNew("wamid.A")).toBe(true);
    vi.useRealTimers();
  });
});
