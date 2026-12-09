/**
 * @file GET /api/admin/room-types — Corniche Hotel website room types for Block Rooms
 * @description Returns ONLY the 9 Corniche Hotel room types sold on the
 *   website (explicitly excludes Ikoyi Apartments, which has its own
 *   separate inquiry flow and must never be touched by room blocks).
 *   Enriches each type with its live physical room count from Anli on a
 *   best-effort basis — if Anli is unreachable, the admin Block Rooms page
 *   still loads and works because blocking is a pure website-side override.
 */

import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getRoomTypes } from "@/lib/channel-manager";
import { getAllRooms, getEffectiveRoomTypeId } from "@/lib/rooms-data";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const websiteRooms = getAllRooms();

  const countByTypeId = new Map<number, number>();
  try {
    const data = await getRoomTypes();
    for (const rt of data.roomTypes) {
      countByTypeId.set(rt.id, rt.rooms.length);
    }
  } catch {
    // Anli unreachable right now — still return the website room types so blocking works offline from Anli
  }

  const roomTypes = websiteRooms
    .map((room) => {
      const id = getEffectiveRoomTypeId(room.slug);
      if (id == null) return null;
      return {
        id,
        slug: room.slug,
        name: room.name,
        totalRooms: countByTypeId.get(id) ?? null,
      };
    })
    .filter((rt): rt is NonNullable<typeof rt> => rt !== null);

  return NextResponse.json({ roomTypes });
}
