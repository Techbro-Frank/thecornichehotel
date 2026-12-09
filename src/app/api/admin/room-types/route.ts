/**
 * @file GET /api/admin/room-types — every Anli room type + its physical rooms
 * @description Powers the Block Rooms page's room picker. Deliberately reads
 *   straight from Anli (not our own rooms-data.ts 9-room marketing list) —
 *   staff may need to block a room type that isn't even on the website yet
 *   (e.g. the Ikoyi apartment type).
 */

import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getRoomTypes } from "@/lib/channel-manager";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const data = await getRoomTypes();
    const roomTypes = data.roomTypes.map((rt) => ({
      id: rt.id,
      name: rt.name,
      rooms: rt.rooms.map((r) => ({ id: r.id, roomNumber: r.roomNumber })),
    }));
    return NextResponse.json({ roomTypes });
  } catch (err) {
    return NextResponse.json({ error: err instanceof Error ? err.message : "Could not load room types" }, { status: 502 });
  }
}
