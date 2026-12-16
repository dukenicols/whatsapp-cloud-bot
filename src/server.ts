import { createApp } from "./app.js";
import type { InboundMessage, StatusUpdate } from "./types.js";

const PORT = Number(process.env.PORT ?? 3000);
const VERIFY_TOKEN = process.env.VERIFY_TOKEN ?? "";
const APP_SECRET = process.env.WHATSAPP_APP_SECRET ?? "";

if (!VERIFY_TOKEN || !APP_SECRET) {
  console.error("Set VERIFY_TOKEN and WHATSAPP_APP_SECRET before starting the server.");
  process.exit(1);
}

async function onMessage(message: InboundMessage): Promise<void> {
  console.log("message from", message.from, "text:", message.text?.body);
}

async function onStatus(status: StatusUpdate): Promise<void> {
  console.log("status", status.id, "->", status.status);
}

const { app } = createApp({
  config: { verifyToken: VERIFY_TOKEN, appSecret: APP_SECRET },
  onMessage,
  onStatus,
});

app.listen(PORT, () => {
  console.log(`webhook server listening on :${PORT}`);
});
