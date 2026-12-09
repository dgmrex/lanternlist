/** Shareable party plans live entirely in the URL hash. */

const CHECKS = ["badges", "hotel", "events", "gas"];

export function emptyChecks() {
  return { badges: false, hotel: false, events: false, gas: false };
}

export function encodeParty(plan) {
  const json = JSON.stringify(plan);
  const bytes = new TextEncoder().encode(json);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}

export function decodeParty(token) {
  try {
    const pad = token.length % 4 === 0 ? "" : "=".repeat(4 - (token.length % 4));
    const b64 = token.replaceAll("-", "+").replaceAll("_", "/") + pad;
    const binary = atob(b64);
    const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
    const data = JSON.parse(new TextDecoder().decode(bytes));
    if (!data || typeof data.con !== "string" || !/^[a-z0-9-]+$/.test(data.con)) return null;
    return data;
  } catch {
    return null;
  }
}

export function partyHash(plan) {
  return `#party=${encodeParty(plan)}`;
}

export function checksFrom(plan) {
  const checks = emptyChecks();
  const raw = plan && plan.checks;
  if (!raw || typeof raw !== "object") return checks;
  for (const key of CHECKS) checks[key] = raw[key] === true;
  return checks;
}

export { CHECKS };
