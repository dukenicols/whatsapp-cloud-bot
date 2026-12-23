import { createApp } from "./app.js";
import { ConversationEngine } from "./conversation.js";
import { toGraphMessage } from "./outbound.js";
import type { InboundMessage, StatusUpdate } from "./types.js";

const PORT = Number(process.env.PORT ?? 3000);
const VERIFY_TOKEN = process.env.VERIFY_TOKEN ?? "";
const APP_SECRET = process.env.WHATSAPP_APP_SECRET ?? "";

if (!VERIFY_TOKEN || !APP_SECRET) {
  console.error("Set VERIFY_TOKEN and WHATSAPP_APP_SECRET before starting the server.");
  process.exit(1);
}

// Stand-in for a real orders table.
const ORDERS: Record<string, string> = {
  A1001: "shipped",
  A1002: "delivered",
  B2002: "processing",
};

const engine = new ConversationEngine((id) => ORDERS[id]);

async function onMessage(message: InboundMessage): Promise<void> {
  const reply = engine.handle(message);
  // Logged instead of sent: wiring this to a real access token is part 4.
  console.log("->", JSON.stringify(toGraphMessage(reply)));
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
