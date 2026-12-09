/**
 * @file Per-physical-room, per-day status for the admin availability grid
 * @description The old version showed one row per room TYPE with a count of
 *   units free that night — not useful when staff need to know exactly
 *   which physical room is free, reserved, or has a guest in it right now.
 *   This builds that instead, from data we already have: Anli's room-type
 *   list (every physical room number) plus its full bookings list (fetched
 *   once, paginated, same approach as scripts/audit-bookings.mjs) — no new
 *   Anli endpoints, just different aggregation, and far fewer calls than
 *   the old day-by-day-per-room-type approach (one bulk bookings fetch for
 *   the whole hotel instead of hundreds of individual day checks).
 *
 *   Website-only room blocks from /admin/block-rooms do NOT touch Anli, so
 *   physical room occupancy here reflects real Anli reservations only. Active
 *   website blocks for the viewed month are returned alongside the physical grid
 *   so staff can also see which room types are blocked on the website.
 */

import { getRoomTypes, listBookings, type AnliBookingListItem } from "@/lib/channel-manager";

export type RoomDayStatus = "available" | "reserved" | "guest_in_house" | "past";

export interface RoomDayCell {
  date: string;
  status: RoomDayStatus;
}

export interface PhysicalRoomStatus {
  roomId: number;
  roomNumber: string;
  roomTypeId: number;
  roomTypeName: string;
  days: RoomDayCell[];
}

function isCancelled(b: AnliBookingListItem): boolean {
  return /cancel/i.test(String(b.bookingStatus ?? ""));
}

async function fetchAllBookings(): Promise<AnliBookingListItem[]> {
  const all: AnliBookingListItem[] = [];
  let offset = 0;
  for (;;) {
    const page = await listBookings({ limit: 100, offset });
    all.push(...page.bookings);
    offset += 100;
    if (!page.bookings.length || all.length >= page.total) break;
  }
  return all;
}

export async function getMonthRoomStatus(month: string): Promise<PhysicalRoomStatus[]> {
  const [year, monthNum] = month.split("-").map(Number);
  const daysInMonth = new Date(year, monthNum, 0).getDate();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [roomTypesRes, bookings] = await Promise.all([getRoomTypes(), fetchAllBookings()]);

  const rangesByRoomNumber = new Map<string, { start: string; end: string }[]>();
  for (const b of bookings) {
    if (isCancelled(b) || !b.roomNumber) continue;
    const start = String(b.startDate).slice(0, 10);
    const end = String(b.endDate).slice(0, 10);
    const list = rangesByRoomNumber.get(b.roomNumber) ?? [];
    list.push({ start, end });
    rangesByRoomNumber.set(b.roomNumber, list);
  }

  const result: PhysicalRoomStatus[] = [];
  for (const rt of roomTypesRes.roomTypes) {
    for (const room of rt.rooms) {
      const ranges = rangesByRoomNumber.get(room.roomNumber) ?? [];
      const days: RoomDayCell[] = [];
      for (let d = 1; d <= daysInMonth; d++) {
        const dateStr = `${month}-${String(d).padStart(2, "0")}`;
        let status: RoomDayStatus;
        if (dateStr < todayStr) {
          status = "past";
        } else {
          const covered = ranges.some((r) => r.start <= dateStr && dateStr < r.end);
          status = !covered ? "available" : dateStr === todayStr ? "guest_in_house" : "reserved";
        }
        days.push({ date: dateStr, status });
      }
      result.push({
        roomId: room.id,
        roomNumber: room.roomNumber,
        roomTypeId: rt.id,
        roomTypeName: rt.name,
        days,
      });
    }
  }
  return result;
}
