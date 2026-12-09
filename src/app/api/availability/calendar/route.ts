/**
 * @file GET /api/availability/calendar — one room's day-by-day availability for a month
 * @description Anli's live-availability endpoint only returns one number for
 *   a whole date range, not a per-day breakdown, so a month view means one
 *   call per day (done here, in parallel, server-side) for ONE room at a
 *   time, combined with website-only room blocks from `room_blocks`.
 *   Each blocked day (inclusive of start_date and end_date) subtracts its
 *   blocked unit count and attaches `blocked` + `blockReason` when availability
 *   reaches 0, so the guest calendar renders every blocked date red and
 *   displays the reason.
 */

import { NextRequest, NextResponse } from "next/server";
import { getRoomBySlug, getEffectiveRoomTypeId } from "@/lib/rooms-data";
import { getLiveAvailability, ChannelManagerError } from "@/lib/channel-manager";
import { ONLINE_BOOKING_PAUSED, BOOKING_PAUSED_MESSAGE } from "@/lib/booking-pause";
import { BLOCK_ALL_SENTINEL, getMonthBlockMap } from "@/lib/room-blocks";
import { addDaysISO, todayISO } from "@/lib/utils";

export interface CalendarDay {
  date: string; // YYYY-MM-DD
  /** null = past date, or availability couldn't be checked right now */
  available: boolean | null;
  roomsAvailable: number | null;
  /** True when an active website block covers this date and leaves 0 rooms available. */
  blocked?: boolean;
  /** Website-only block reason to show guests on the calendar. */
  blockReason?: string | null;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const roomSlug = searchParams.get("roomSlug");
  const month = searchParams.get("month"); // YYYY-MM

  if (!roomSlug || !month || !/^\d{4}-\d{2}$/.test(month)) {
    return NextResponse.json({ error: "roomSlug and month (YYYY-MM) are required" }, { status: 400 });
  }

  if (ONLINE_BOOKING_PAUSED) {
    return NextResponse.json({ error: BOOKING_PAUSED_MESSAGE, paused: true }, { status: 503 });
  }

  const room = getRoomBySlug(roomSlug);
  const roomTypeId = getEffectiveRoomTypeId(roomSlug);
  if (!room || roomTypeId == null) {
    return NextResponse.json({ error: "Live availability isn't connected for this room yet." }, { status: 404 });
  }

  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const monthStartStr = `${month}-01`;
  const monthEndStr = `${month}-${String(daysInMonth).padStart(2, "0")}`;
  const todayStr = todayISO();

  const blockMap = await getMonthBlockMap(roomTypeId, monthStartStr, monthEndStr);

  const dates = Array.from({ length: daysInMonth }, (_, idx) => `${month}-${String(idx + 1).padStart(2, "0")}`);

  const days: CalendarDay[] = await Promise.all(
    dates.map(async (dateStr): Promise<CalendarDay> => {
      if (dateStr < todayStr) {
        return { date: dateStr, available: null, roomsAvailable: null };
      }

      const blockInfo = blockMap.get(dateStr);
      const blockedUnits = blockInfo?.blockedUnits ?? 0;
      const reasonText = blockInfo?.reasons.length ? blockInfo.reasons.join(" · ") : null;

      // Short-circuit Anli call when the entire room type is website-blocked on this date:
      // saves unnecessary Anli traffic and guarantees red blocked state even if Anli hiccups.
      if (blockedUnits >= BLOCK_ALL_SENTINEL) {
        return {
          date: dateStr,
          available: false,
          roomsAvailable: 0,
          blocked: true,
          blockReason: reasonText,
        };
      }

      const nextDayStr = addDaysISO(dateStr, 1);
      try {
        const live = await getLiveAvailability({ roomTypeId, checkInDate: dateStr, checkOutDate: nextDayStr });
        const match = live.roomTypes.find((rt) => rt.roomTypeId === roomTypeId) ?? live.roomTypes[0];
        const anliAvailable = match?.roomsAvailable ?? 0;
        const effectiveAvailable = Math.max(0, anliAvailable - blockedUnits);
        const isBlockedOut = effectiveAvailable === 0 && blockedUnits > 0;

        return {
          date: dateStr,
          available: (match?.available ?? false) && effectiveAvailable > 0,
          roomsAvailable: effectiveAvailable,
          blocked: isBlockedOut || undefined,
          blockReason: isBlockedOut ? reasonText : undefined,
        };
      } catch (err) {
        if (err instanceof ChannelManagerError) {
          return { date: dateStr, available: null, roomsAvailable: null };
        }
        throw err;
      }
    })
  );

  return NextResponse.json({ roomSlug, month, days });
}
