export type InboundMessage = {
  from: string;
  id: string;
  timestamp: string;
  type: string;
  text?: { body: string };
};

export type StatusUpdate = {
  id: string;
  status: "sent" | "delivered" | "read" | "failed";
  timestamp: string;
  recipient_id: string;
};

export type ChangeValue = {
  messaging_product: "whatsapp";
  metadata: { display_phone_number: string; phone_number_id: string };
  messages?: InboundMessage[];
  statuses?: StatusUpdate[];
};

export type WebhookPayload = {
  object: string;
  entry: Array<{
    id: string;
    changes: Array<{ field: string; value: ChangeValue }>;
  }>;
};
