// Shared Brevo helpers for the Netlify functions.
export const BREVO = "https://api.brevo.com/v3";
export const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

export async function brevo(path, body) {
  const res = await fetch(BREVO + path, {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "content-type": "application/json", accept: "application/json" },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { ok: res.ok, status: res.status, text };
}

// Brevo silently drops unknown contact attributes, so create any that are missing first.
export async function ensureAttributes(keys, numeric = new Set()) {
  try {
    const res = await fetch(BREVO + "/contacts/attributes", { headers: { "api-key": process.env.BREVO_API_KEY, accept: "application/json" } });
    if (!res.ok) return;
    const have = new Set(((await res.json()).attributes || []).map((a) => a.name));
    for (const k of keys) {
      if (have.has(k)) continue;
      const r = await brevo(`/contacts/attributes/normal/${k}`, { type: numeric.has(k) ? "float" : "text" });
      if (!r.ok) console.error("Brevo attribute create failed", k, r.status, r.text);
    }
  } catch (e) { console.error("ensureAttributes", e); }
}

// Create or update a contact; retries with basics if the full attribute set is rejected.
export async function upsertContact(email, attrs, listIds, numeric) {
  for (const k of Object.keys(attrs)) if (attrs[k] === undefined || attrs[k] === "" || Number.isNaN(attrs[k])) delete attrs[k];
  await ensureAttributes(Object.keys(attrs), numeric);
  let r = await brevo("/contacts", { email, attributes: attrs, listIds, updateEnabled: true });
  if (!r.ok) {
    console.error("Brevo contact (full) failed, retrying basic", r.status, r.text);
    r = await brevo("/contacts", { email, attributes: attrs.FIRSTNAME ? { FIRSTNAME: attrs.FIRSTNAME } : {}, listIds, updateEnabled: true });
    if (!r.ok) console.error("Brevo contact (basic) failed", r.status, r.text);
  }
  return r;
}

// Plain-English reason from a failed Brevo call (shown to EDIFY, and to the user when a send fails).
export function brevoReason(r) {
  if (!r) return "unknown error";
  if (r.missing) return `${r.missing} is not set for Netlify Functions`;
  let msg = ""; try { msg = JSON.parse(r.text || "{}").message || ""; } catch { msg = String(r.text || ""); }
  if (/unrecogni[sz]ed IP|authori[sz]ed IP/i.test(msg)) return "Brevo blocked the request because Netlify's IP address isn't authorized (Brevo > Security > Authorized IPs: turn blocking off)";
  if (r.status === 403 && /not authori[sz]ed for resource/i.test(msg)) return `this Brevo API key has restricted permissions and isn't allowed to do this (${msg}). In Brevo > SMTP & API > API keys, use a key with full access, or one that includes transactional emails`;
  if (r.status === 401) return "Brevo rejected the API key (BREVO_API_KEY is wrong, revoked, or an SMTP key instead of an API key)";
  if (/sender/i.test(msg)) return `Brevo rejected the sender (SENDER_EMAIL must be a verified sender): ${msg}`;
  return `Brevo error ${r.status || ""}: ${msg || "no details"}`.trim();
}

// Live check of the Brevo setup, for /api/portal/health.
export async function brevoCheck() {
  if (!process.env.BREVO_API_KEY) return { ok: false, reason: brevoReason({ missing: "BREVO_API_KEY" }) };
  if (!process.env.SENDER_EMAIL) return { ok: false, reason: brevoReason({ missing: "SENDER_EMAIL" }) };
  try {
    const res = await fetch(BREVO + "/account", { headers: { "api-key": process.env.BREVO_API_KEY, accept: "application/json" } });
    const text = await res.text();
    // A key with restricted permissions can't read the account but may still send. Only a real send proves it.
    if (res.status === 403 && /not authori[sz]ed for resource/i.test(text)) return { ok: null, restricted: true, reason: "the API key has restricted permissions, so this check can't read your Brevo account. Open this page with ?send=1 at the end to send a real test email" };
    if (!res.ok) return { ok: false, reason: brevoReason({ status: res.status, text }) };
    const s = await fetch(BREVO + "/senders", { headers: { "api-key": process.env.BREVO_API_KEY, accept: "application/json" } });
    const senders = s.ok ? (await s.json()).senders || [] : [];
    const want = process.env.SENDER_EMAIL.trim().toLowerCase();
    const match = senders.find((x) => String(x.email).toLowerCase() === want);
    if (s.ok && !match) return { ok: false, reason: `SENDER_EMAIL (${want}) is not a sender in this Brevo account` };
    if (match && match.active === false) return { ok: false, reason: `Sender ${want} is not active in Brevo` };
    return { ok: true, sender: want };
  } catch (e) { return { ok: false, reason: `Couldn't reach Brevo: ${e.message}` }; }
}

export const sender = () => ({ email: process.env.SENDER_EMAIL, name: process.env.SENDER_NAME || "EDIFY" });
export const listIds = (envName) => (process.env[envName] ? [parseInt(process.env[envName], 10)] : undefined);
export const rowsTable = (obj) => "<table cellpadding=\"4\">" + Object.entries(obj).map(([k, v]) => `<tr><td valign="top"><b>${esc(k)}</b></td><td>${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("") + "</table>";
