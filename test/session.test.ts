import { describe, expect, it } from "vitest";
import { SessionStore } from "../src/session.js";

describe("SessionStore", () => {
  it("returns the fallback for an unknown key", () => {
    const store = new SessionStore<string>(1000);
    expect(store.get("alice", "default")).toBe("default");
  });

  it("returns what was set", () => {
    const store = new SessionStore<string>(1000);
    store.set("alice", "awaiting_order_id", 0);
    expect(store.get("alice", "default", 500)).toBe("awaiting_order_id");
  });

  it("expires an entry once it's older than the TTL", () => {
    const store = new SessionStore<string>(1000);
    store.set("alice", "awaiting_order_id", 0);
    expect(store.get("alice", "default", 999)).toBe("awaiting_order_id");
    expect(store.get("alice", "default", 1001)).toBe("default");
  });

  it("sliding TTL: a touch resets the clock for the next read", () => {
    const store = new SessionStore<string>(1000);
    store.set("alice", "step-1", 0);
    store.set("alice", "step-2", 900);
    expect(store.get("alice", "default", 1800)).toBe("step-2");
  });

  it("keeps independent keys independent", () => {
    const store = new SessionStore<string>(1000);
    store.set("alice", "a", 0);
    store.set("bob", "b", 0);
    expect(store.get("alice", "default", 500)).toBe("a");
    expect(store.get("bob", "default", 500)).toBe("b");
  });

  it("size() reflects sweeping", () => {
    const store = new SessionStore<string>(1000);
    store.set("alice", "a", 0);
    store.set("bob", "b", 0);
    expect(store.size(500)).toBe(2);
    expect(store.size(1001)).toBe(0);
  });
});
