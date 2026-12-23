import { describe, expect, it } from "vitest";
import { matchIntent } from "../src/intents.js";

describe("matchIntent", () => {
  it.each([
    ["hola", "greeting"],
    ["Hi there", "greeting"],
    ["hello!", "greeting"],
    ["where's my order", "order_status"],
    ["necesito rastrear mi pedido", "order_status"],
    ["help", "help"],
    ["menu por favor", "help"],
    ["cancelar", "cancel"],
    ["never mind, stop", "cancel"],
    ["asdfgh", "unknown"],
    ["", "unknown"],
  ] as const)("matches %j to %s", (text, expected) => {
    expect(matchIntent(text)).toBe(expected);
  });

  it("prefers cancel over greeting when both are present", () => {
    expect(matchIntent("hola, cancelar")).toBe("cancel");
  });
});
