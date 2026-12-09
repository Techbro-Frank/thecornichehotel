/**
 * @file GET /api/admin/room-status?month=YYYY-MM
 * @description Every physical room x every day of the month, one of four
 *   states (available / reserved / guest_in_house / past) — see
 *   src/lib/room-status.ts for how that's derived.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getMonthRoomStatus } from "@/lib/room-status";
import { listActiveBlocksInMonth } from "@/lib/room-blocks";

export async function GET(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const month = request.nextUrl.searchParams.get("month");
  if (!month || !/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json({ error: "month (YYYY-MM) is required" }, { status: 400 });
  }

  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(daysInMonth).padStart(2, "0")}`;

  try {
    const [rooms, websiteBlocks] = await Promise.all([
      getMonthRoomStatus(month),
      listActiveBlocksInMonth(monthStart, monthEnd),
    ]);
    return NextResponse.json({ month, rooms, websiteBlocks });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not load room status" }, { status: 502 });
  }
}
