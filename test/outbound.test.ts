import { describe, expect, it } from "vitest";
import { toGraphMessage } from "../src/outbound.js";
import type { Reply } from "../src/conversation.js";

describe("toGraphMessage", () => {
  it("builds a text message for a session reply", () => {
    const reply: Reply = { to: "573001112233", kind: "session", body: "Order A1001: shipped." };
    expect(toGraphMessage(reply)).toEqual({
      messaging_product: "whatsapp",
      to: "573001112233",
      type: "text",
      text: { body: "Order A1001: shipped." },
    });
  });

  it("builds a template message with params as body components, in template order", () => {
    const reply: Reply = {
      to: "573001112233",
      kind: "template",
      template: "order_status_update",
      params: { status: "shipped", order_id: "A1001" },
    };
    expect(toGraphMessage(reply)).toEqual({
      messaging_product: "whatsapp",
      to: "573001112233",
      type: "template",
      template: {
        name: "order_status_update",
        language: { code: "en_US" },
        components: [
          {
            type: "body",
            parameters: [
              { type: "text", text: "A1001" },
              { type: "text", text: "shipped" },
            ],
          },
        ],
      },
    });
  });

  it("rejects a template that doesn't exist", () => {
    const reply: Reply = { to: "573001112233", kind: "template", template: "nope", params: {} };
    expect(() => toGraphMessage(reply)).toThrow(/Unknown template/);
  });

  it("rejects a template call missing a required param", () => {
    const reply: Reply = {
      to: "573001112233",
      kind: "template",
      template: "order_status_update",
      params: { order_id: "A1001" },
    };
    expect(() => toGraphMessage(reply)).toThrow(/missing params: status/);
  });
});
