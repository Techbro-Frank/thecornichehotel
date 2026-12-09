/**
 * @file POST /api/admin/login
 */

import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyCredentials, createSessionToken, SESSION_COOKIE, SESSION_COOKIE_OPTIONS } from "@/lib/admin-auth";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => null);
  const email = typeof body?.email === "string" ? body.email : "";
  const password = typeof body?.password === "string" ? body.password : "";

  if (!email || !password || !verifyCredentials(email, password)) {
    return NextResponse.json({ error: "Invalid email or password." }, { status: 401 });
  }

  const token = createSessionToken(email.trim().toLowerCase());
  const store = await cookies();
  store.set(SESSION_COOKIE, token, SESSION_COOKIE_OPTIONS);

  return NextResponse.json({ ok: true });
}
