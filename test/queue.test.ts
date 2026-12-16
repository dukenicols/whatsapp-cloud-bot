import { describe, expect, it } from "vitest";
import { InMemoryQueue } from "../src/queue.js";

describe("InMemoryQueue", () => {
  it("processes a job once when the handler succeeds on the first try", async () => {
    const seen: string[] = [];
    const queue = new InMemoryQueue<string>(async (payload) => {
      seen.push(payload);
    });

    queue.enqueue({ id: "1", payload: "hello" });
    await queue.drain();

    expect(seen).toEqual(["hello"]);
    expect(queue.getHistory()).toEqual([{ jobId: "1", attempt: 1, ok: true }]);
  });

  it("retries with backoff and eventually succeeds", async () => {
    let calls = 0;
    const queue = new InMemoryQueue<string>(
      async () => {
        calls++;
        if (calls < 3) {
          throw new Error("downstream blip");
        }
      },
      { maxAttempts: 5, baseDelayMs: 1 }
    );

    queue.enqueue({ id: "1", payload: "hello" });
    await queue.drain();

    expect(calls).toBe(3);
    const history = queue.getHistory();
    expect(history.map((h) => h.ok)).toEqual([false, false, true]);
  });

  it("gives up after maxAttempts and records every failed attempt", async () => {
    let calls = 0;
    const queue = new InMemoryQueue<string>(
      async () => {
        calls++;
        throw new Error("always fails");
      },
      { maxAttempts: 3, baseDelayMs: 1 }
    );

    queue.enqueue({ id: "1", payload: "hello" });
    await queue.drain();

    expect(calls).toBe(3);
    expect(queue.getHistory().every((h) => !h.ok)).toBe(true);
  });

  it("processes jobs in order, one at a time", async () => {
    const order: string[] = [];
    const queue = new InMemoryQueue<string>(async (payload) => {
      order.push(payload);
    });

    queue.enqueue({ id: "1", payload: "a" });
    queue.enqueue({ id: "2", payload: "b" });
    queue.enqueue({ id: "3", payload: "c" });
    await queue.drain();

    expect(order).toEqual(["a", "b", "c"]);
  });
});
