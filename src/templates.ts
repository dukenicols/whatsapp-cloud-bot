/**
 * Meta's 24-hour customer service window: a business can send free-form
 * text only while it's "replying" — within 24 hours of that user's last
 * message. Anything sent outside that window, like an order update nobody
 * asked for right now, has to be a pre-approved template instead, with
 * fixed placeholders the API checks before it accepts the send.
 */
export type Template = { name: string; params: readonly string[] };

export const TEMPLATES: Record<string, Template> = {
  order_status_update: { name: "order_status_update", params: ["order_id", "status"] },
};
