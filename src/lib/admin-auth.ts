/**
 * @file Admin auth — single hardcoded Corniche login, no user table
 * @description There's exactly one account (the hotel's own email, set via
 *   ADMIN_EMAIL/ADMIN_PASSWORD env vars — never in code or git), so this
 *   skips a full auth library in favor of the same hand-rolled HMAC pattern
 *   already used for Paystack/Anli webhook signatures: a signed, httpOnly
 *   session cookie containing the email + an expiry, verified with
 *   ADMIN_SESSION_SECRET. No database session table, nothing to expire
 *   server-side to log someone out early — rotating ADMIN_SESSION_SECRET
 *   invalidates every existing session at once if that's ever needed.
 */

import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";

export const SESSION_COOKIE = "corniche_admin_session";
const SESSION_MAX_AGE_SECONDS = 60 * 60 * 24 * 7; // 7 days

function secret(): string {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s) throw new Error("ADMIN_SESSION_SECRET is not set.");
  return s;
}

function sign(payload: string): string {
  return createHmac("sha256", secret()).update(payload).digest("hex");
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  return bufA.length === bufB.length && timingSafeEqual(bufA, bufB);
}

/** Constant-time check against the one configured admin account. */
export function verifyCredentials(email: string, password: string): boolean {
  const expectedEmail = process.env.ADMIN_EMAIL ?? "";
  const expectedPassword = process.env.ADMIN_PASSWORD ?? "";
  if (!expectedEmail || !expectedPassword) return false;
  return safeEqual(email.trim().toLowerCase(), expectedEmail.trim().toLowerCase()) && safeEqual(password, expectedPassword);
}

export function createSessionToken(email: string): string {
  const expiresAt = Date.now() + SESSION_MAX_AGE_SECONDS * 1000;
  // Email is base64url-encoded before going into the token — it contains its
  // own "." (e.g. gmail.com), which would otherwise collide with the "."
  // delimiter between fields and break parsing on the other side.
  const payload = `${Buffer.from(email, "utf8").toString("base64url")}.${expiresAt}`;
  return `${payload}.${sign(payload)}`;
}

export function verifySessionToken(token: string): { email: string } | null {
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  const [emailB64, expiresAtStr, signature] = parts;
  const payload = `${emailB64}.${expiresAtStr}`;
  if (!safeEqual(sign(payload), signature)) return null;
  const expiresAt = Number(expiresAtStr);
  if (!Number.isFinite(expiresAt) || Date.now() > expiresAt) return null;
  return { email: Buffer.from(emailB64, "base64url").toString("utf8") };
}

/** Server Component / Route Handler helper — reads the session cookie, if any. */
export async function getAdminSession(): Promise<{ email: string } | null> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  return verifySessionToken(token);
}

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  secure: process.env.NODE_ENV === "production",
  sameSite: "lax" as const,
  path: "/",
  maxAge: SESSION_MAX_AGE_SECONDS,
};
