/**
 * @file Room blocks — pure website-side override, never touches Anli
 * @description An admin "block" stops the WEBSITE from selling a room type
 *   for a date range — it has nothing to do with Anli at all. It does not
 *   create, modify, or cancel anything in Anli's system; front desk never
 *   sees it, because it was never there. It only affects what this website
 *   shows as available and what checkout will accept, by subtracting
 *   `rooms_count` from whatever Anli's live availability reports for any
 *   night the block covers.
 *
 *   Block dates (`start_date` and `end_date`) are BOTH INCLUSIVE: blocking
 *   Dec 11 to Dec 31 blocks every night from Dec 11 through Dec 31 inclusive,
 *   so all of Dec 11..31 show red on the calendar and cannot be booked as stay
 *   nights (checking out on the morning of Dec 11 after staying Dec 10 is
 *   still allowed). "Entire room type" uses BLOCK_ALL_SENTINEL (999) so it
 *   always drives effective availability to zero regardless of physical room
 *   count in Anli.
 */

import { getDb } from "@/lib/db";

export const BLOCK_ALL_SENTINEL = 999;

export interface RoomBlock {
  id: number;
  room_slug: string;
  room_name: string;
  anli_room_type_id: number;
  start_date: string;
  end_date: string;
  rooms_count: number;
  reason: string | null;
  internal_note: string | null;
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
  reason: string | null;
  internalNote?: string | null;
  createdBy: string;
}

export interface RangeBlockSummary {
  maxBlockedUnits: number;
  reasons: string[];
}

export interface DayBlockInfo {
  blockedUnits: number;
  reasons: string[];
}

export async function createRoomBlock(input: NewRoomBlockInput): Promise<RoomBlock> {
  const db = await getDb();
  const res = await db.execute({
    sql: `INSERT INTO room_blocks (
      room_slug, room_name, anli_room_type_id, start_date, end_date,
      rooms_count, reason, internal_note, anli_booking_codes, created_by, status
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, '[]', ?, 'active')`,
    args: [
      input.roomSlug,
      input.roomName,
      input.anliRoomTypeId,
      input.startDate,
      input.endDate,
      input.roomsCount,
      input.reason,
      input.internalNote ?? null,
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

function iterateNights(startInclusive: string, endExclusive: string): string[] {
  const out: string[] = [];
  for (
    let d = new Date(`${startInclusive}T00:00:00Z`);
    d < new Date(`${endExclusive}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

function iterateInclusiveDates(startInclusive: string, endInclusive: string): string[] {
  const out: string[] = [];
  for (
    let d = new Date(`${startInclusive}T00:00:00Z`);
    d <= new Date(`${endInclusive}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() + 1)
  ) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}

/**
 * Returns the worst-case blocked units across every stay night in [checkIn, checkOut)
 * along with the distinct public reasons for any active blocks covering the stay.
 * Note: block start_date..end_date are inclusive, while guest checkOut is exclusive.
 */
export async function getRangeBlockSummary(
  anliRoomTypeId: number,
  checkIn: string,
  checkOut: string
): Promise<RangeBlockSummary> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT start_date, end_date, rooms_count, reason FROM room_blocks
          WHERE status = 'active' AND anli_room_type_id = ? AND start_date < ? AND ? <= end_date`,
    args: [anliRoomTypeId, checkOut, checkIn],
  });
  const blocks = res.rows as unknown as {
    start_date: string;
    end_date: string;
    rooms_count: number;
    reason: string | null;
  }[];
  if (blocks.length === 0) return { maxBlockedUnits: 0, reasons: [] };

  let maxBlockedUnits = 0;
  const reasonSet = new Set<string>();

  for (const night of iterateNights(checkIn, checkOut)) {
    const covering = blocks.filter((b) => b.start_date <= night && night <= b.end_date);
    const total = covering.reduce((sum, b) => sum + Number(b.rooms_count), 0);
    if (total > maxBlockedUnits) {
      maxBlockedUnits = total;
    }
    for (const b of covering) {
      if (b.reason?.trim()) reasonSet.add(b.reason.trim());
    }
  }

  return { maxBlockedUnits, reasons: Array.from(reasonSet) };
}

/** Convenience wrapper returning only the max blocked units across [checkIn, checkOut). */
export async function getMaxBlockedUnitsInRange(
  anliRoomTypeId: number,
  checkIn: string,
  checkOut: string
): Promise<number> {
  const { maxBlockedUnits } = await getRangeBlockSummary(anliRoomTypeId, checkIn, checkOut);
  return maxBlockedUnits;
}

/**
 * Loads all active blocks overlapping [monthStart, monthEnd] (both inclusive)
 * in a single query and returns a per-date map of blocked unit counts + reasons.
 */
export async function getMonthBlockMap(
  anliRoomTypeId: number,
  monthStart: string,
  monthEnd: string
): Promise<Map<string, DayBlockInfo>> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT start_date, end_date, rooms_count, reason FROM room_blocks
          WHERE status = 'active' AND anli_room_type_id = ? AND start_date <= ? AND ? <= end_date`,
    args: [anliRoomTypeId, monthEnd, monthStart],
  });
  const blocks = res.rows as unknown as {
    start_date: string;
    end_date: string;
    rooms_count: number;
    reason: string | null;
  }[];

  const map = new Map<string, DayBlockInfo>();
  if (blocks.length === 0) return map;

  for (const dateStr of iterateInclusiveDates(monthStart, monthEnd)) {
    const covering = blocks.filter((b) => b.start_date <= dateStr && dateStr <= b.end_date);
    if (covering.length === 0) continue;
    const blockedUnits = covering.reduce((sum, b) => sum + Number(b.rooms_count), 0);
    const reasons = Array.from(
      new Set(covering.map((b) => b.reason?.trim()).filter((r): r is string => Boolean(r)))
    );
    map.set(dateStr, { blockedUnits, reasons });
  }

  return map;
}

/** Lists active blocks overlapping [monthStart, monthEnd] across all room types (for admin views). */
export async function listActiveBlocksInMonth(monthStart: string, monthEnd: string): Promise<RoomBlock[]> {
  const db = await getDb();
  const res = await db.execute({
    sql: `SELECT * FROM room_blocks
          WHERE status = 'active' AND start_date <= ? AND ? <= end_date
          ORDER BY start_date ASC`,
    args: [monthEnd, monthStart],
  });
  return res.rows as unknown as RoomBlock[];
}
