/**
 * @file TEMPORARY — GET /api/admin/debug-booking?code=... — direct Anli booking lookup
 * @description Added solely to investigate the 2026-12-08 double-booking incident
 *   while the investigating machine's local network couldn't reach Anli directly
 *   (production could). Delete this route once the incident is closed out.
 */

import { NextRequest, NextResponse } from "next/server";
import { getBooking } from "@/lib/channel-manager";

export async function GET(request: NextRequest) {
  const code = request.nextUrl.searchParams.get("code");
  if (!code) return NextResponse.json({ error: "code required" }, { status: 400 });
  try {
    const booking = await getBooking(code);
    return NextResponse.json(booking);
  } catch (err) {
    return NextResponse.json({ error: String(err) }, { status: 502 });
  }
}
