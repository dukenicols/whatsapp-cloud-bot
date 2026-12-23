import { describe, expect, it } from "vitest";
import { ConversationEngine, SESSION_WINDOW_MS } from "../src/conversation.js";
import type { InboundMessage } from "../src/types.js";

const FROM = "573001112233";

function msg(body: string, id = "wamid.1"): InboundMessage {
  return { from: FROM, id, timestamp: "1790022604", type: "text", text: { body } };
}

const ORDERS: Record<string, string> = { A1001: "shipped", B2002: "delivered" };

function engine() {
  return new ConversationEngine((id) => ORDERS[id]);
}

describe("ConversationEngine.handle", () => {
  it("greets and stays idle", () => {
    const e = engine();
    const reply = e.handle(msg("hola"), new Date(0));
    expect(reply).toEqual({ to: FROM, kind: "session", body: expect.stringContaining("Hi!") });
    // Still idle: a second greeting greets again instead of expecting an order id.
    const second = e.handle(msg("hi"), new Date(1000));
    expect(second.body).toContain("Hi!");
  });

  it("walks the order-status flow to a known order", () => {
    const e = engine();
    const start = e.handle(msg("I want to check my order"), new Date(0));
    expect(start.body).toContain("order ID");

    const result = e.handle(msg("a1001"), new Date(1000));
    expect(result.body).toBe("Order A1001: shipped.");
  });

  it("reports an order it doesn't know about", () => {
    const e = engine();
    e.handle(msg("order"), new Date(0));
    const result = e.handle(msg("Z9999"), new Date(1000));
    expect(result.body).toBe("I don't have an order Z9999 on file.");
  });

  it("re-prompts on a malformed order id without leaving the flow", () => {
    const e = engine();
    e.handle(msg("order"), new Date(0));
    const bad = e.handle(msg("??"), new Date(1000));
    expect(bad.body).toContain("doesn't look like an order ID");

    const good = e.handle(msg("B2002"), new Date(2000));
    expect(good.body).toBe("Order B2002: delivered.");
  });

  it("cancels out of the order-status flow", () => {
    const e = engine();
    e.handle(msg("order"), new Date(0));
    const cancelled = e.handle(msg("cancel"), new Date(1000));
    expect(cancelled.body).toBe("Cancelled.");

    // Back to idle: a bare order id is no longer treated as an answer.
    const after = e.handle(msg("A1001"), new Date(2000));
    expect(after.body).not.toContain("Order A1001");
  });

  it("falls back to idle after the flow goes stale", () => {
    const e = engine();
    e.handle(msg("order"), new Date(0));
    // More than the 10-minute flow TTL later, with no reply in between.
    const stale = e.handle(msg("A1001"), new Date(11 * 60 * 1000));
    expect(stale.body).not.toContain("Order A1001");
  });

  it("gives help on an unrecognized message", () => {
    const e = engine();
    const reply = e.handle(msg("asdkjfh"), new Date(0));
    expect(reply.body).toContain("didn't get that");
  });
});

describe("ConversationEngine.notifyOrderUpdate", () => {
  it("sends plain text inside the 24-hour session window", () => {
    const e = engine();
    e.handle(msg("hola"), new Date(0));
    const notice = e.notifyOrderUpdate(FROM, "A1001", "shipped", new Date(SESSION_WINDOW_MS - 1));
    expect(notice).toEqual({ to: FROM, kind: "session", body: "Update on order A1001: shipped." });
  });

  it("falls back to a template once the window has closed", () => {
    const e = engine();
    e.handle(msg("hola"), new Date(0));
    const notice = e.notifyOrderUpdate(FROM, "A1001", "shipped", new Date(SESSION_WINDOW_MS + 1));
    expect(notice).toEqual({
      to: FROM,
      kind: "template",
      template: "order_status_update",
      params: { order_id: "A1001", status: "shipped" },
    });
  });

  it("uses a template for a sender we've never heard from", () => {
    const e = engine();
    const notice = e.notifyOrderUpdate("unknown-sender", "A1001", "shipped", new Date(0));
    expect(notice.kind).toBe("template");
  });
});
