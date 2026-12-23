import type { Reply } from "./conversation.js";
import { TEMPLATES } from "./templates.js";

/** The exact body `POST /{phone-number-id}/messages` expects, per Reply kind. */
export type GraphMessage =
  | { messaging_product: "whatsapp"; to: string; type: "text"; text: { body: string } }
  | {
      messaging_product: "whatsapp";
      to: string;
      type: "template";
      template: {
        name: string;
        language: { code: string };
        components: Array<{ type: "body"; parameters: Array<{ type: "text"; text: string }> }>;
      };
    };

export function toGraphMessage(reply: Reply, languageCode = "en_US"): GraphMessage {
  if (reply.kind === "session") {
    return { messaging_product: "whatsapp", to: reply.to, type: "text", text: { body: reply.body } };
  }

  const template = TEMPLATES[reply.template];
  if (!template) {
    throw new Error(`Unknown template: ${reply.template}`);
  }

  const missing = template.params.filter((p) => !(p in reply.params));
  if (missing.length > 0) {
    throw new Error(`Template ${reply.template} is missing params: ${missing.join(", ")}`);
  }

  return {
    messaging_product: "whatsapp",
    to: reply.to,
    type: "template",
    template: {
      name: template.name,
      language: { code: languageCode },
      components: [
        {
          type: "body",
          parameters: template.params.map((p) => ({ type: "text", text: reply.params[p] })),
        },
      ],
    },
  };
}
