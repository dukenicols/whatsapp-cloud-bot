export type Intent = "greeting" | "order_status" | "help" | "cancel" | "unknown";

// Checked in order, first match wins — "cancel" before "greeting" so
// "hola, cancelar" cancels instead of just saying hi.
const PATTERNS: ReadonlyArray<readonly [Intent, RegExp]> = [
  ["cancel", /\b(cancel|cancelar|stop|salir)\b/i],
  ["greeting", /^\s*(hola|hi|hello|hey|buenas)\b/i],
  ["help", /\b(help|ayuda|menu|men[uú])\b/i],
  ["order_status", /\b(order|pedido|tracking|rastre[oa])\b/i],
];

export function matchIntent(text: string): Intent {
  for (const [intent, pattern] of PATTERNS) {
    if (pattern.test(text)) {
      return intent;
    }
  }
  return "unknown";
}
