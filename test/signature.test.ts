import { createHmac } from "node:crypto";
import { describe, expect, it } from "vitest";
import { verifySignature } from "../src/signature.js";

const SECRET = "test-app-secret";

function sign(body: Buffer, secret = SECRET): string {
  return "sha256=" + createHmac("sha256", secret).update(body).digest("hex");
}

describe("verifySignature", () => {
  it("accepts a signature computed with the right secret", () => {
    const body = Buffer.from(JSON.stringify({ hello: "world" }));
    expect(verifySignature(body, sign(body), SECRET)).toBe(true);
  });

  it("rejects a signature computed with the wrong secret", () => {
    const body = Buffer.from(JSON.stringify({ hello: "world" }));
    expect(verifySignature(body, sign(body, "wrong-secret"), SECRET)).toBe(false);
  });

  it("rejects a body that was tampered with after signing", () => {
    const original = Buffer.from(JSON.stringify({ amount: 10 }));
    const tampered = Buffer.from(JSON.stringify({ amount: 1000 }));
    expect(verifySignature(tampered, sign(original), SECRET)).toBe(false);
  });

  it("rejects a missing header", () => {
    const body = Buffer.from("{}");
    expect(verifySignature(body, undefined, SECRET)).toBe(false);
  });

  it("rejects a header without the sha256= prefix", () => {
    const body = Buffer.from("{}");
    expect(verifySignature(body, "deadbeef", SECRET)).toBe(false);
  });
});
