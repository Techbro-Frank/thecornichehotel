/**
 * @file Room blocks repository
 * @description An admin "block" takes real rooms out of inventory for a date
 *   range (maintenance, renovation, caution after an overbooking incident,
 *   etc.) by creating real holding reservations directly in Anli — one per
 *   room unit requested, guest name "HOTEL HOLD — Not a Guest". Anli is the
 *   single source of truth for availability everywhere else in this app
 *   (search, calendars, checkout all call its live-availability endpoint
 *   directly), so a block made this way is automatically respected with zero
 *   extra logic anywhere else — nothing to keep in sync. This table just
 *   gives staff a way to see/manage blocks from our own admin UI without
 *   needing Anli's own dashboard, and to undo one (cancels every hold
 *   booking it created).
 */

import { getDb } from "@/lib/db";

export interface RoomBlock {
  id: number;
  room_slug: string;
  room_name: string;
  anli_room_type_id: number;
  start_date: string;
  end_date: string;
  rooms_count: number;
  room_numbers: string | null; // JSON-encoded string[], only when specific rooms were chosen
  reason: string | null;
  anli_booking_codes: string; // JSON-encoded string[]
  created_by: string;
  status: "active" | "cancelled";
  created_at: string;
  cancelled_at: string | null;
}

export interface NewRoomBlockInput {
  roomSlug: string;
  roomName: string;
  anliRoomTypeId: number;
  startDate: string;
  endDate: string;
  roomsCount: number;
  roomNumbers: string[] | null;
  reason: string | null;
  createdBy: string;
  anliBookingCodes: string[];
}

export async function createRoomBlock(input: NewRoomBlockInput): Promise<RoomBlock> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT INTO room_blocks (
      room_slug, room_name, anli_room_type_id, start_date, end_date,
      rooms_count, room_numbers, reason, anli_booking_codes, created_by, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'active')`,
    args: [
      input.roomSlug,
      input.roomName,
      input.anliRoomTypeId,
      input.startDate,
      input.endDate,
      input.roomsCount,
      input.roomNumbers ? JSON.stringify(input.roomNumbers) : null,
      input.reason,
      JSON.stringify(input.anliBookingCodes),
      input.createdBy,
    ],
  });
  return (await getRoomBlockById(Number(res.lastInsertRowid)))!;
}

export async function getRoomBlockById(id: number): Promise<RoomBlock | undefined> {
  const db = await getDb();
  const res = await db.execute({ sql: "SELECT * FROM room_blocks WHERE id = ?", args: [id] });
  return res.rows[0] ? (res.rows[0] as unknown as RoomBlock) : undefined;
}

export async function listRoomBlocks(): Promise<RoomBlock[]> {
  const db = await getDb();
  const res = await db.execute("SELECT * FROM room_blocks ORDER BY created_at DESC");
  return res.rows as unknown as RoomBlock[];
}

export async function cancelRoomBlock(id: number): Promise<void> {
  const db = await getDb();
  await db.execute({
    sql: "UPDATE room_blocks SET status = 'cancelled', cancelled_at = CURRENT_TIMESTAMP WHERE id = ?",
    args: [id],
  });
}
