import { SessionStore } from "./session.js";
import { matchIntent } from "./intents.js";
import type { InboundMessage } from "./types.js";

export type ConversationState = { step: "idle" } | { step: "awaiting_order_id" };

export type OrderLookup = (orderId: string) => string | undefined;

export type Reply =
  | { to: string; kind: "session"; body: string }
  | { to: string; kind: "template"; template: string; params: Record<string, string> };

// A half-finished flow ("what's your order ID?") goes stale fast — ten
// minutes of silence and the next message starts over at idle.
const FLOW_TTL_MS = 10 * 60 * 1000;

// Meta's customer service window: see src/templates.ts.
export const SESSION_WINDOW_MS = 24 * 60 * 60 * 1000;

const ORDER_ID_PATTERN = /^[a-z0-9]{4,12}$/i;
const HELP_TEXT = 'I can check an order\'s status. Say "order" to start, or "cancel" to stop.';

export class ConversationEngine {
  private readonly flow: SessionStore<ConversationState>;
  private readonly lastInbound: SessionStore<number>;

  constructor(
    private readonly lookupOrder: OrderLookup,
    stores: { flow?: SessionStore<ConversationState>; lastInbound?: SessionStore<number> } = {}
  ) {
    this.flow = stores.flow ?? new SessionStore<ConversationState>(FLOW_TTL_MS);
    this.lastInbound = stores.lastInbound ?? new SessionStore<number>(SESSION_WINDOW_MS + 60_000);
  }

  /** Replying to something the user just sent is always inside the window. */
  handle(message: InboundMessage, now: Date = new Date()): Reply {
    const from = message.from;
    const text = (message.text?.body ?? "").trim();
    const t = now.getTime();
    this.lastInbound.set(from, t, t);

    const state = this.flow.get(from, { step: "idle" }, t);
    const body = state.step === "idle" ? this.handleIdle(from, text, t) : this.handleAwaitingOrderId(from, text, t);

    return { to: from, kind: "session", body };
  }

  /** An unprompted send (e.g. a shipping update) has to check the window first. */
  notifyOrderUpdate(to: string, orderId: string, status: string, now: Date = new Date()): Reply {
    const t = now.getTime();
    const entry = this.lastInbound.getEntry(to, t);
    const withinWindow = entry !== undefined && t - entry.touchedAt < SESSION_WINDOW_MS;

    if (withinWindow) {
      return { to, kind: "session", body: `Update on order ${orderId}: ${status}.` };
    }
    return { to, kind: "template", template: "order_status_update", params: { order_id: orderId, status } };
  }

  private handleIdle(from: string, text: string, now: number): string {
    const intent = matchIntent(text);
    this.flow.set(from, { step: intent === "order_status" ? "awaiting_order_id" : "idle" }, now);

    switch (intent) {
      case "greeting":
        return "Hi! " + HELP_TEXT;
      case "help":
        return HELP_TEXT;
      case "order_status":
        return "Sure — what's your order ID?";
      case "cancel":
        return "Nothing to cancel yet. " + HELP_TEXT;
      default:
        return "Sorry, I didn't get that. " + HELP_TEXT;
    }
  }

  private handleAwaitingOrderId(from: string, text: string, now: number): string {
    if (matchIntent(text) === "cancel") {
      this.flow.set(from, { step: "idle" }, now);
      return "Cancelled.";
    }

    if (!ORDER_ID_PATTERN.test(text)) {
      // Keep the flow alive — don't let one bad guess reset the conversation.
      this.flow.set(from, { step: "awaiting_order_id" }, now);
      return 'That doesn\'t look like an order ID. Try again, or say "cancel".';
    }

    const id = text.toUpperCase();
    const status = this.lookupOrder(id);
    this.flow.set(from, { step: "idle" }, now);
    return status ? `Order ${id}: ${status}.` : `I don't have an order ${id} on file.`;
  }
}
