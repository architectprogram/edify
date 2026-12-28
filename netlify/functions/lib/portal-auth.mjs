// Sign-in for the client portal: email + password, a signed session cookie, and emailed
// set-password links (welcome, invite, forgot password). Tokens are HMAC-SHA256 signed with
// PORTAL_SECRET (Netlify env). Passwords are stored only as scrypt hashes.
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

// purpose: "login" (old emailed link), "setpw" (set-password link) or "session" (cookie).
// v: password version the token was issued against, so a set-password link works once.
export function signToken({ email, role, purpose, ttlSeconds, v, s }, now = Date.now()) {
  const payload = b64u(JSON.stringify({ e: email, r: role, p: purpose, x: Math.floor(now / 1000) + ttlSeconds, ...(v !== undefined ? { v } : {}), ...(s ? { s } : {}) }));
  return `${payload}.${sig(payload)}`;
}

export function verifyToken(token, purpose, now = Date.now()) {
  if (!token || typeof token !== "string" || !token.includes(".")) return null;
  const [payload, s] = token.split(".");
  const expected = sig(payload);
  if (!s || s.length !== expected.length || !crypto.timingSafeEqual(Buffer.from(s), Buffer.from(expected))) return null;
  let d; try { d = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")); } catch { return null; }
  if (d.p !== purpose || !d.e || d.x < Math.floor(now / 1000)) return null;
  return { email: d.e, role: d.r === "admin" ? "admin" : "client", ...(d.v !== undefined ? { v: d.v } : {}), ...(d.s ? { s: d.s } : {}) };
}

// ---- passwords (scrypt) ----
const SCRYPT = { N: 16384, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
export const PASSWORD_MIN = 8;
export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const h = crypto.scryptSync(String(pw).normalize("NFKC"), salt, 32, SCRYPT);
  return `s1$${salt.toString("base64url")}$${h.toString("base64url")}`;
}
export function checkPassword(pw, stored) {
  const [tag, salt, hash] = String(stored || "").split("$");
  if (tag !== "s1" || !salt || !hash) return false;
  const want = Buffer.from(hash, "base64url");
  const got = crypto.scryptSync(String(pw ?? "").normalize("NFKC"), Buffer.from(salt, "base64url"), want.length, SCRYPT);
  return crypto.timingSafeEqual(got, want);
}
export function passwordProblem(pw) {
  const s = String(pw ?? "");
  if (s.length < PASSWORD_MIN) return `Use at least ${PASSWORD_MIN} characters.`;
  if (s.length > 200) return "That password is too long.";
  return null;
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
