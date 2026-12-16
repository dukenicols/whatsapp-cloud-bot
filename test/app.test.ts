import { createHmac } from "node:crypto";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/app.js";
import type { WebhookPayload } from "../src/types.js";

const VERIFY_TOKEN = "verify-me";
const APP_SECRET = "app-secret";

function sign(body: unknown): string {
  const raw = Buffer.from(JSON.stringify(body));
  return "sha256=" + createHmac("sha256", APP_SECRET).update(raw).digest("hex");
}

function messagePayload(id: string): WebhookPayload {
  return {
    object: "whatsapp_business_account",
    entry: [
      {
        id: "WABA_ID",
        changes: [
          {
            field: "messages",
            value: {
              messaging_product: "whatsapp",
              metadata: { display_phone_number: "15550001111", phone_number_id: "PNID" },
              messages: [
                { from: "573001112233", id, timestamp: "1790022604", type: "text", text: { body: "hola" } },
              ],
            },
          },
        ],
      },
    ],
  };
}

describe("GET /webhook (verification handshake)", () => {
  it("echoes the challenge when mode and token match", async () => {
    const { app } = createApp({
      config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET },
      onMessage: async () => {},
    });

    const res = await request(app)
      .get("/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": VERIFY_TOKEN, "hub.challenge": "12345" });

    expect(res.status).toBe(200);
    expect(res.text).toBe("12345");
  });

  it("rejects the wrong verify token", async () => {
    const { app } = createApp({
      config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET },
      onMessage: async () => {},
    });

    const res = await request(app)
      .get("/webhook")
      .query({ "hub.mode": "subscribe", "hub.verify_token": "wrong", "hub.challenge": "12345" });

    expect(res.status).toBe(403);
  });
});

describe("POST /webhook (message and status traffic)", () => {
  it("rejects a request with no valid signature", async () => {
    const onMessage = vi.fn(async () => {});
    const { app } = createApp({ config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET }, onMessage });
    const body = messagePayload("wamid.1");

    const res = await request(app).post("/webhook").send(body);

    expect(res.status).toBe(401);
    expect(onMessage).not.toHaveBeenCalled();
  });

  it("acks 200 immediately and processes the message once signed correctly", async () => {
    const onMessage = vi.fn(async () => {});
    const { app, queue } = createApp({ config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET }, onMessage });
    const body = messagePayload("wamid.1");

    const res = await request(app).post("/webhook").set("x-hub-signature-256", sign(body)).send(body);

    expect(res.status).toBe(200);
    await queue.drain();
    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it("drops a retried delivery of the same wamid instead of processing it twice", async () => {
    const onMessage = vi.fn(async () => {});
    const { app, queue } = createApp({ config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET }, onMessage });
    const body = messagePayload("wamid.retry-case");

    await request(app).post("/webhook").set("x-hub-signature-256", sign(body)).send(body);
    await request(app).post("/webhook").set("x-hub-signature-256", sign(body)).send(body);
    await queue.drain();

    expect(onMessage).toHaveBeenCalledTimes(1);
  });

  it("routes a status change to onStatus instead of onMessage", async () => {
    const onMessage = vi.fn(async () => {});
    const onStatus = vi.fn(async () => {});
    const { app, queue } = createApp({
      config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET },
      onMessage,
      onStatus,
    });
    const body: WebhookPayload = {
      object: "whatsapp_business_account",
      entry: [
        {
          id: "WABA_ID",
          changes: [
            {
              field: "messages",
              value: {
                messaging_product: "whatsapp",
                metadata: { display_phone_number: "15550001111", phone_number_id: "PNID" },
                statuses: [
                  { id: "wamid.1", status: "delivered", timestamp: "1790022604", recipient_id: "573001112233" },
                ],
              },
            },
          ],
        },
      ],
    };

    await request(app).post("/webhook").set("x-hub-signature-256", sign(body)).send(body);
    await queue.drain();

    expect(onStatus).toHaveBeenCalledTimes(1);
    expect(onMessage).not.toHaveBeenCalled();
  });
});
