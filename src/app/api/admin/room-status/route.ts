/**
 * @file GET /api/admin/room-status?month=YYYY-MM
 * @description Every physical room x every day of the month, one of four
 *   states (available / reserved / guest_in_house / past) — see
 *   src/lib/room-status.ts for how that's derived.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getMonthRoomStatus } from "@/lib/room-status";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const month = request.nextUrl.searchParams.get("month");
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json({ error: "month (YYYY-MM) is required" }, { status: 400 });
  }

  try {
    const rooms = await getMonthRoomStatus(month);
    return NextResponse.json({ month, rooms });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not load room status" }, { status: 502 });
  }
}
