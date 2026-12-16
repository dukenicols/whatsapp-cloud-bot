import express, { type Express, type Request } from "express";
import { verifySignature } from "./signature.js";
import { IdempotencyStore } from "./idempotency.js";
import { InMemoryQueue } from "./queue.js";
import type { InboundMessage, StatusUpdate, WebhookPayload } from "./types.js";

export type AppConfig = {
  verifyToken: string;
  appSecret: string;
};

export type AppDeps = {
  config: AppConfig;
  onMessage: (message: InboundMessage) => Promise<void>;
  onStatus?: (status: StatusUpdate) => Promise<void>;
  idempotency?: IdempotencyStore;
  queue?: InMemoryQueue<InboundMessage>;
};

type RequestWithRawBody = Request & { rawBody?: Buffer };

export function createApp(deps: AppDeps): { app: Express; queue: InMemoryQueue<InboundMessage> } {
  const { config, onMessage, onStatus } = deps;
  const idempotency = deps.idempotency ?? new IdempotencyStore();
  const queue = deps.queue ?? new InMemoryQueue<InboundMessage>(onMessage);

  const app = express();

  app.use(
    express.json({
      verify: (req, _res, buf) => {
        (req as RequestWithRawBody).rawBody = Buffer.from(buf);
      },
    })
  );

  // One-time verification handshake Meta sends when you save the webhook URL.
  app.get("/webhook", (req, res) => {
    const mode = req.query["hub.mode"];
    const token = req.query["hub.verify_token"];
    const challenge = req.query["hub.challenge"];

    if (mode === "subscribe" && token === config.verifyToken) {
      res.status(200).send(challenge);
      return;
    }
    res.sendStatus(403);
  });

  // Real traffic: every inbound message and every delivery status change.
  app.post("/webhook", (req, res) => {
    const rawBody = (req as RequestWithRawBody).rawBody ?? Buffer.alloc(0);
    const signature = req.header("x-hub-signature-256");

    if (!verifySignature(rawBody, signature, config.appSecret)) {
      res.sendStatus(401);
      return;
    }

    // Ack first, always — Meta retries anything slow, and a retry storm
    // turns one customer message into several.
    res.sendStatus(200);

    const payload = req.body as WebhookPayload;
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        for (const message of change.value.messages ?? []) {
          if (idempotency.markIfNew(message.id)) {
            queue.enqueue({ id: message.id, payload: message });
          }
        }
        for (const status of change.value.statuses ?? []) {
          void onStatus?.(status);
        }
      }
    }
  });

  return { app, queue };
}
