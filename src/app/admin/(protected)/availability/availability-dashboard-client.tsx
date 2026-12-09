"use client";

/**
 * @file AvailabilityDashboardClient — every physical room x one month
 * @description Replaced the old per-room-TYPE count view (which could only
 *   ever show one aggregate number per type, hiding which specific room was
 *   in which state) with one row per physical room, each day colored by
 *   exactly one of four plain states — nothing left to interpret. Backed by
 *   /api/admin/room-status, which derives this from Anli's own room list and
 *   bookings list (see src/lib/room-status.ts).
 */

import { Fragment, useEffect, useRef, useState } from "react";
import { addMonths, format, startOfMonth, subMonths } from "date-fns";
import { CalendarDays, ChevronDown, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";

type RoomDayStatus = "available" | "reserved" | "guest_in_house" | "past";

interface RoomDayCell {
  date: string;
  status: RoomDayStatus;
}

interface PhysicalRoomStatus {
  roomId: number;
  roomNumber: string;
  roomTypeId: number;
  roomTypeName: string;
  days: RoomDayCell[];
}

interface WebsiteBlockSummary {
  id: number;
  anli_room_type_id: number;
  start_date: string;
  end_date: string;
  rooms_count: number;
  reason: string | null;
}

const STATUS_LABELS: Record<RoomDayStatus, string> = {
  available: "Available",
  reserved: "Reserved",
  guest_in_house: "Guest In House",
  past: "Past date / unavailable",
};

const STATUS_CLASSES: Record<RoomDayStatus, string> = {
  available: "bg-emerald-600",
  reserved: "bg-amber-500",
  guest_in_house: "bg-blue-600",
  past: "bg-beige-light",
};

export default function AvailabilityDashboardClient() {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [cache, setCache] = useState<Record<string, { rooms: PhysicalRoomStatus[]; websiteBlocks: WebsiteBlockSummary[] }>>({});
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [collapsedGroups, setCollapsedGroups] = useState<Set<string>>(new Set());
  const requestId = useRef(0);

  function toggleGroup(typeName: string) {
    setCollapsedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(typeName)) next.delete(typeName);
      else next.add(typeName);
      return next;
    });
  }

  const monthKey = format(cursor, "yyyy-MM");
  const cached = cache[monthKey];
  const rooms = cached?.rooms;
  const websiteBlocks = cached?.websiteBlocks ?? [];

  useEffect(() => {
    const myRequest = ++requestId.current;
    if (cache[monthKey]) return;

    setError(null);
    setLoading(true);
    fetch(`/api/admin/room-status?month=${monthKey}`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (requestId.current !== myRequest) return;
        setCache((prev) => ({ ...prev, [monthKey]: { rooms: data.rooms, websiteBlocks: data.websiteBlocks ?? [] } }));
      })
      .catch(() => {
        if (requestId.current === myRequest) setError("Could not load room status — try flipping the month back and forward.");
      })
      .finally(() => {
        if (requestId.current === myRequest) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey]);

  const daysInMonth = rooms?.[0]?.days.length ?? 0;
  const dayNumbers = Array.from({ length: daysInMonth }, (_, i) => i + 1);

  const groups: { typeId: number; typeName: string; rooms: PhysicalRoomStatus[] }[] = [];
  if (rooms) {
    for (const room of rooms) {
      let group = groups.find((g) => g.typeName === room.roomTypeName);
      if (!group) {
        group = { typeId: room.roomTypeId, typeName: room.roomTypeName, rooms: [] };
        groups.push(group);
      }
      group.rooms.push(room);
    }
  }

  return (
    <div>
      <div className="flex items-center gap-3 mb-2">
        <CalendarDays size={22} className="text-gold" />
        <h1 className="font-[family-name:var(--font-heading)] text-2xl text-dark tracking-[0.05em] uppercase font-light">
          Room Availability — Every Room
        </h1>
      </div>
      <p className="text-sm text-muted mb-6">
        Physical room occupancy live from Anli. Website-only blocks (if any) are shown next to each room type and do not affect Anli.
      </p>

      <div className="bg-white border border-border p-4 md:p-6">
        <div className="sticky top-0 z-20 bg-white -mx-4 md:-mx-6 px-4 md:px-6 pt-0">
          <div className="flex items-center justify-between mb-5">
            <button
              type="button"
              onClick={() => setCursor((c) => subMonths(c, 1))}
              className="p-2 text-muted hover:text-gold transition-colors"
              aria-label="Previous month"
            >
              <ChevronLeft size={18} />
            </button>
            <p className="text-base font-medium text-dark">{format(cursor, "MMMM yyyy")}</p>
            <button
              type="button"
              onClick={() => setCursor((c) => addMonths(c, 1))}
              className="p-2 text-muted hover:text-gold transition-colors"
              aria-label="Next month"
            >
              <ChevronRight size={18} />
            </button>
          </div>

          <div className="flex flex-wrap items-center gap-5 mb-5 pb-5 border-b border-border text-[11px] text-muted">
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-emerald-600" /> Available
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-amber-500" /> Reserved
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-blue-600" /> Guest In House
          </span>
          <span className="flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm bg-beige-light border border-border" /> Past date / unavailable
          </span>
          </div>
        </div>

        {error && <p className="text-xs text-red-600 mb-4">{error}</p>}

        {loading && !rooms && (
          <div className="flex items-center justify-center py-16">
            <Loader2 size={24} className="text-gold animate-spin" />
          </div>
        )}

        {rooms && (
          <div className="overflow-x-auto">
            <table className="border-collapse w-full">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-white z-10 text-left text-[11px] uppercase tracking-wider text-muted font-medium pr-4 pb-2 min-w-[110px]">
                    Room
                  </th>
                  {dayNumbers.map((d) => (
                    <th key={d} className="text-[10px] text-muted font-medium pb-2 w-7 text-center">
                      {d}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {groups.map((group) => {
                  const collapsed = collapsedGroups.has(group.typeName);
                  const typeBlocks = websiteBlocks.filter((b) => b.anli_room_type_id === group.typeId);
                  return (
                    <Fragment key={group.typeName}>
                      <tr>
                        <td colSpan={daysInMonth + 1} className="pt-4 pb-1">
                          <div className="flex flex-wrap items-center gap-3">
                            <button
                              type="button"
                              onClick={() => toggleGroup(group.typeName)}
                              className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-dark hover:text-gold transition-colors"
                            >
                              <ChevronDown size={14} className={`transition-transform ${collapsed ? "-rotate-90" : ""}`} />
                              {group.typeName}
                              <span className="text-muted font-normal normal-case">· {group.rooms.length} room(s)</span>
                            </button>
                            {typeBlocks.map((b) => (
                              <span
                                key={b.id}
                                className="text-[11px] bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded-sm"
                              >
                                Website blocked {b.start_date} → {b.end_date}: {b.reason ?? "Blocked"}
                              </span>
                            ))}
                          </div>
                        </td>
                      </tr>
                      {!collapsed &&
                        group.rooms.map((room) => (
                          <tr key={room.roomId} className="border-t border-border">
                            <td className="sticky left-0 bg-white z-10 text-sm text-dark py-1.5 pr-4 pl-5 whitespace-nowrap">
                              {room.roomNumber}
                            </td>
                            {room.days.map((day) => (
                              <td key={day.date} className="p-0.5">
                                <div
                                  className={`w-6 h-6 rounded-sm ${STATUS_CLASSES[day.status]}`}
                                  title={`${day.date}: ${STATUS_LABELS[day.status]}`}
                                />
                              </td>
                            ))}
                          </tr>
                        ))}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
