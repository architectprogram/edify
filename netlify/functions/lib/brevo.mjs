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

export const sender = () => ({ email: process.env.SENDER_EMAIL, name: process.env.SENDER_NAME || "EDIFY" });
export const listIds = (envName) => (process.env[envName] ? [parseInt(process.env[envName], 10)] : undefined);
export const rowsTable = (obj) => "<table cellpadding=\"4\">" + Object.entries(obj).map(([k, v]) => `<tr><td valign="top"><b>${esc(k)}</b></td><td>${esc(v).replace(/\n/g, "<br>")}</td></tr>`).join("") + "</table>";
