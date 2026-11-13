/**
 * Display-neutral provider labels for end-user WhatsApp screens.
 * Technical provider names and credentials remain unchanged server-side.
 */
export function connectionUiMessage(value) {
  return String(value ?? "")
    .replace(/\bUAZAPI\b/gi, "plataforma de conexão")
    .replace(/\bBase44\b/gi, "Next Delivery");
}
