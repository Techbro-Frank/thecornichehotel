/**
 * @file GET/POST /api/admin/blocks — list or create website-side room blocks
 * @description Pure website-side override: NEVER writes to Anli or touches
 *   Ikoyi Apartments. Blocking a room type removes those units from website
 *   availability, calendars, and checkout for every night from startDate
 *   through endDate (both inclusive), and displays the chosen reason to
 *   website guests.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminSession } from "@/lib/admin-auth";
import { getAllRooms, getEffectiveRoomTypeId } from "@/lib/rooms-data";
import { BLOCK_ALL_SENTINEL, createRoomBlock, listRoomBlocks } from "@/lib/room-blocks";

const requestSchema = z.object({
  roomTypeId: z.number().int(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  mode: z.enum(["entire", "count"]),
  roomsCount: z.number().int().min(1).max(50).optional(),
  reasonCategory: z.string().min(1).max(120),
  customReason: z.string().max(240).optional(),
  internalNote: z.string().max(500).optional(),
});

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const blocks = await listRoomBlocks();
  return NextResponse.json({ blocks });
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const { roomTypeId, startDate, endDate, mode, reasonCategory, customReason, internalNote } = parsed.data;

  if (startDate > endDate) {
    return NextResponse.json({ error: "End date cannot be before start date." }, { status: 400 });
  }

  const room = getAllRooms().find((r) => getEffectiveRoomTypeId(r.slug) === roomTypeId);
  if (!room) {
    return NextResponse.json({ error: "Room type not found on the Corniche website." }, { status: 400 });
  }

  const roomsCount = mode === "entire" ? BLOCK_ALL_SENTINEL : Math.max(1, parsed.data.roomsCount ?? 1);

  const trimmedCustom = customReason?.trim() ?? "";
  if (reasonCategory === "Other" && !trimmedCustom) {
    return NextResponse.json({ error: "Please enter the reason to show on the website." }, { status: 400 });
  }

  const reason = reasonCategory === "Other" ? trimmedCustom : reasonCategory.trim();
  const cleanInternalNote = internalNote?.trim() || null;

  const block = await createRoomBlock({
    roomSlug: room.slug,
    roomName: room.name,
    anliRoomTypeId: roomTypeId,
    startDate,
    endDate,
    roomsCount,
    reason,
    internalNote: cleanInternalNote,
    createdBy: session.email,
  });

  return NextResponse.json({ block });
}
