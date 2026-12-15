// Sign-in for the client portal: emailed sign-in links and a signed session cookie.
// No passwords. Tokens are HMAC-SHA256 signed with PORTAL_SECRET (Netlify env).
import crypto from "node:crypto";

export const COOKIE = "edify_portal";
export const SESSION_DAYS = 30;
const b64u = (s) => Buffer.from(s).toString("base64url");

function secret() {
  const s = process.env.PORTAL_SECRET;
  if (!s || s.length < 24) throw new Error("PORTAL_SECRET is missing or shorter than 24 characters");
  return s;
}
const sig = (data) => crypto.createHmac("sha256", secret()).update(data).digest("base64url");

// purpose: "login" (emailed link) or "session" (cookie)
export function signToken({ email, role, purpose, ttlSeconds }, now = Date.now()) {
  const payload = b64u(JSON.stringify({ e: email, r: role, p: purpose, x: Math.floor(now / 1000) + ttlSeconds }));
  return `${payload}.${sig(payload)}`;
}

export function verifyToken(token, purpose, now = Date.now()) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, s] = token.split(".");
  const expected = sig(payload);
  if (!s || s.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) return null;
  let d; try { d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return null; }
  if (d.p !== purpose || !d.e || d.x < Math.floor(now / 1000)) return null;
  return { email: d.e, role: d.r === "admin" ? "admin" : "client" };
}

export const adminEmails = () => String(process.env.ADMIN_EMAILS || "").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
export const isAdminEmail = (email) => adminEmails().includes(String(email || "").toLowerCase());

export function readCookie(req) {
  const raw = req.headers.get("cookie") || "";
  for (const part of raw.split(";")) {
    const [k, ...v] = part.trim().split("=");
    if (k === COOKIE) return v.join("=");
  }
  return null;
}

export function sessionCookie(token, secure = true) {
  return `${COOKIE}=${token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}${secure ? "; Secure" : ""}`;
}
export const clearCookie = (secure = true) => `${COOKIE}=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0${secure ? "; Secure" : ""}`;
