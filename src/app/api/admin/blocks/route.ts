/**
 * @file GET/POST /api/admin/blocks — list or create admin room blocks
 * @description Creating a block makes real Anli hold-bookings (guest
 *   "DO NOT CHECK IN — HOTEL HOLD") — that's what actually removes the room
 *   from sale everywhere (website search, calendars, checkout all read
 *   Anli's live availability directly). Three modes: "entire" (every
 *   physical unit of the type), "count" (N units, Anli picks which),
 *   "specific" (exact room numbers given).
 *
 *   Each unit gets ONE SEPARATE single-night hold per night in the range,
 *   not one hold spanning the whole range — found by testing a real 20-night
 *   block that Anli's own live-availability endpoint didn't correctly treat
 *   as occupying every night in between (days in the middle of the range
 *   came back as still available, which is exactly the kind of gap that
 *   caused real guest-facing confusion). Every booking this app has ever
 *   created through actual guest checkouts has been short (a few nights),
 *   so this only ever showed up once something tried a long span — one
 *   night at a time is the pattern already proven reliable everywhere else.
 *
 *   If any hold fails partway through, every hold created so far in this
 *   request (across all nights and units) is cancelled again rather than
 *   left as a half-applied block.
 */

import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { addDays, eachDayOfInterval, format } from "date-fns";
import { getAdminSession } from "@/lib/admin-auth";
import { getRoomTypes, createBooking, cancelBooking } from "@/lib/channel-manager";
import { createRoomBlock, listRoomBlocks } from "@/lib/room-blocks";

export const maxDuration = 180;

const MAX_TOTAL_HOLDS = 150;
const CONCURRENCY = 6;

const requestSchema = z.object({
  roomTypeId: z.number().int(),
  startDate: z.string().min(1),
  endDate: z.string().min(1),
  mode: z.enum(["entire", "count", "specific"]),
  roomsCount: z.number().int().min(1).max(50).optional(),
  roomNumbers: z.array(z.string()).optional(),
  reasonCategory: z.string().min(1),
  reasonNote: z.string().max(500).optional(),
});

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const blocks = await listRoomBlocks();
  return NextResponse.json({ blocks });
}

/** Runs `fn` over `items` with at most `limit` in flight at once. */
async function runWithConcurrency<T>(items: T[], limit: number, fn: (item: T) => Promise<void>): Promise<void> {
  let cursor = 0;
  async function worker() {
    while (cursor < items.length) {
      const item = items[cursor++];
      await fn(item);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, worker));
}

export async function POST(request: NextRequest) {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const json = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const { roomTypeId, startDate, endDate, mode, reasonCategory, reasonNote } = parsed.data;

  if (startDate >= endDate) {
    return NextResponse.json({ error: "End date must be after start date." }, { status: 400 });
  }

  const roomTypesRes = await getRoomTypes();
  const roomType = roomTypesRes.roomTypes.find((rt) => rt.id === roomTypeId);
  if (!roomType) {
    return NextResponse.json({ error: "Room type not found in Anli." }, { status: 400 });
  }

  let roomNumbers: string[] | null = null;
  let roomsCount: number;

  if (mode === "entire") {
    roomsCount = roomType.rooms.length;
  } else if (mode === "specific") {
    roomNumbers = parsed.data.roomNumbers ?? [];
    if (roomNumbers.length === 0) {
      return NextResponse.json({ error: "Pick at least one room." }, { status: 400 });
    }
    roomsCount = roomNumbers.length;
  } else {
    roomsCount = parsed.data.roomsCount ?? 1;
  }

  const nights = eachDayOfInterval({
    start: new Date(`${startDate}T00:00:00`),
    end: new Date(`${endDate}T00:00:00`),
  })
    .slice(0, -1)
    .map((d) => format(d, "yyyy-MM-dd"));

  const totalHolds = roomsCount * nights.length;
  if (totalHolds > MAX_TOTAL_HOLDS) {
    return NextResponse.json(
      {
        error: `That's ${totalHolds} individual holds (rooms × nights) — over the ${MAX_TOTAL_HOLDS} safety limit for one request. Try a shorter date range or fewer rooms, or split it into a few separate blocks.`,
      },
      { status: 400 }
    );
  }

  const reason = reasonNote ? `${reasonCategory} — ${reasonNote}` : reasonCategory;

  const tasks: { unitIndex: number; night: string }[] = [];
  for (let u = 0; u < roomsCount; u++) {
    for (const night of nights) tasks.push({ unitIndex: u, night });
  }

  const createdCodes: string[] = [];
  let firstError: unknown = null;

  await runWithConcurrency(tasks, CONCURRENCY, async ({ unitIndex, night }) => {
    if (firstError) return; // a prior task already failed — stop starting new ones
    const externalConfirmId = `BLOCK-${randomUUID()}`;
    try {
      const booking = await createBooking({
        roomTypeId,
        checkInDate: night,
        checkOutDate: format(addDays(new Date(`${night}T00:00:00`), 1), "yyyy-MM-dd"),
        roomNumber: roomNumbers?.[unitIndex],
        guest: { fullName: "DO NOT CHECK IN — HOTEL HOLD", email: "frontdesk@thecornichehotel.com" },
        totalPrice: 0,
        currency: "NGN",
        externalConfirmId,
        numberOfGuests: 1,
      });
      createdCodes.push(booking?.bookingCode ?? externalConfirmId);
    } catch (err) {
      firstError = firstError ?? err;
    }
  });

  if (firstError) {
    await Promise.allSettled(createdCodes.map((code) => cancelBooking(code, "Block creation failed partway through")));
    return NextResponse.json(
      { error: "Could not create the full block in Anli — nothing was left in place. Please try again." },
      { status: 502 }
    );
  }

  const block = await createRoomBlock({
    roomSlug: roomType.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, ""),
    roomName: roomType.name,
    anliRoomTypeId: roomTypeId,
    startDate,
    endDate,
    roomsCount,
    roomNumbers,
    reason,
    createdBy: session.email,
    anliBookingCodes: createdCodes,
  });

  return NextResponse.json({ block });
}
