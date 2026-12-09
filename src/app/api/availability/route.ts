/**
 * @file GET /api/availability — live room availability for a stay
 * @description Proxies the Channel Manager's live-availability endpoint per
 *   room (keeps the API key server-side) and applies any active website-side
 *   room blocks from `room_blocks` (pure website override, never in Anli).
 *   When a room is reduced to 0 availability and an active block covers the
 *   dates, `blockReason` carries the admin's chosen website reason.
 */

import { NextRequest, NextResponse } from "next/server";
import { getAllRooms, getEffectiveRoomTypeId } from "@/lib/rooms-data";
import { getLiveAvailability, ChannelManagerError } from "@/lib/channel-manager";
import { ONLINE_BOOKING_PAUSED } from "@/lib/booking-pause";
import { BLOCK_ALL_SENTINEL, getRangeBlockSummary } from "@/lib/room-blocks";

export interface AvailabilityResult {
  slug: string;
  name: string;
  price: string;
  configured: boolean;
  /** The Anli room-type id actually used for this result — needed downstream to create the booking. */
  roomTypeId: number | null;
  roomsAvailable: number | null;
  nightlyRate: number | null;
  totalPrice: number | null;
  available: boolean | null;
  /** True when online booking is paused site-wide (see booking-pause.ts). */
  paused?: boolean;
  /** Website-only block reason when an active block covers these dates and leaves 0 rooms available. */
  blockReason?: string | null;
}

export async function GET(request: NextRequest) {
  const searchParams = request.nextUrl.searchParams;
  const checkIn = searchParams.get("checkIn");
  const checkOut = searchParams.get("checkOut");
  const roomSlug = searchParams.get("roomSlug");

  if (!checkIn || !checkOut) {
    return NextResponse.json({ error: "checkIn and checkOut (YYYY-MM-DD) are required" }, { status: 400 });
  }

  const rooms = getAllRooms().filter((r) => !roomSlug || r.slug === roomSlug);

  const results: AvailabilityResult[] = await Promise.all(
    rooms.map(async (room): Promise<AvailabilityResult> => {
      const base = { slug: room.slug, name: room.name, price: room.price };
      const effectiveRoomTypeId = getEffectiveRoomTypeId(room.slug);

      if (ONLINE_BOOKING_PAUSED) {
        return { ...base, configured: false, paused: true, roomTypeId: null, roomsAvailable: null, nightlyRate: null, totalPrice: null, available: null };
      }

      if (effectiveRoomTypeId == null) {
        return { ...base, configured: false, roomTypeId: null, roomsAvailable: null, nightlyRate: null, totalPrice: null, available: null };
      }

      const blockSummary = await getRangeBlockSummary(effectiveRoomTypeId, checkIn, checkOut);

      try {
        const live = await getLiveAvailability({
          roomTypeId: effectiveRoomTypeId,
          checkInDate: checkIn,
          checkOutDate: checkOut,
        });
        const match = live.roomTypes.find((rt) => rt.roomTypeId === effectiveRoomTypeId) ?? live.roomTypes[0];
        const anliAvailable = match?.roomsAvailable ?? 0;
        const effectiveAvailable = Math.max(0, anliAvailable - blockSummary.maxBlockedUnits);
        const isAvailable = (match?.available ?? false) && effectiveAvailable > 0;
        const blockReason =
          effectiveAvailable === 0 && blockSummary.maxBlockedUnits > 0 && blockSummary.reasons.length > 0
            ? blockSummary.reasons.join(" · ")
            : null;

        return {
          ...base,
          configured: true,
          roomTypeId: effectiveRoomTypeId,
          roomsAvailable: effectiveAvailable,
          nightlyRate: match?.nightlyRate ?? null,
          totalPrice: match?.totalPrice ?? null,
          available: isAvailable,
          blockReason,
        };
      } catch (err) {
        if (err instanceof ChannelManagerError) {
          if (blockSummary.maxBlockedUnits >= BLOCK_ALL_SENTINEL) {
            return {
              ...base,
              configured: true,
              roomTypeId: effectiveRoomTypeId,
              roomsAvailable: 0,
              nightlyRate: null,
              totalPrice: null,
              available: false,
              blockReason: blockSummary.reasons.join(" · ") || null,
            };
          }
          return { ...base, configured: false, roomTypeId: null, roomsAvailable: null, nightlyRate: null, totalPrice: null, available: null };
        }
        throw err;
      }
    })
  );

  return NextResponse.json({ checkIn, checkOut, paused: ONLINE_BOOKING_PAUSED, rooms: results });
}
