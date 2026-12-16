import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Meta signs every webhook POST body with the app secret and sends the
 * result as `X-Hub-Signature-256: sha256=<hex>`. Verifying it stops anyone
 * who finds the callback URL from posting fake messages or status updates.
 */
export function verifySignature(
  rawBody: Buffer,
  signatureHeader: string | undefined,
  appSecret: string
): boolean {
  if (!signatureHeader || !signatureHeader.startsWith("sha256=")) {
    return false;
  }

  const expectedHex = createHmac("sha256", appSecret).update(rawBody).digest("hex");
  const expected = Buffer.from(expectedHex, "utf8");
  const received = Buffer.from(signatureHeader.slice("sha256=".length), "utf8");

  if (expected.length !== received.length) {
    return false;
  }

  return timingSafeEqual(expected, received);
}
