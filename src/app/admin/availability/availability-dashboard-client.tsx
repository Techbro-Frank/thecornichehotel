"use client";

/**
 * @file AvailabilityDashboardClient — all rooms x one month, straight from Anli
 * @description Fetches each room's day-by-day calendar from the same
 *   /api/availability/calendar route the guest-facing per-room calendar
 *   already uses (src/components/rooms/availability-calendar.tsx) — nothing
 *   new on the Anli-calling side, just a different view over the same real
 *   data. Rooms load one at a time (not all 9 at once) so a month flip
 *   doesn't fire a sudden burst of ~280 simultaneous Anli calls — each
 *   room's row appears as its own data arrives, which also reads better than
 *   a single long blank wait. Each month fetched is cached per room for the
 *   rest of the session, same pattern as the per-room version.
 */

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { addMonths, eachDayOfInterval, endOfMonth, format, startOfMonth, subMonths } from "date-fns";
import { Bell, CalendarDays, ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import type { CalendarDay } from "@/app/api/availability/calendar/route";

interface RoomSummary {
  slug: string;
  name: string;
}

type RoomMonthData = Record<string, CalendarDay[] | undefined>; // keyed by room slug

function cellClasses(day: CalendarDay | undefined): string {
  if (!day || day.available == null) return "bg-beige-light text-muted/40";
  if (day.roomsAvailable === 0) return "bg-red-600 text-white";
  if ((day.roomsAvailable ?? 0) <= 2) return "bg-amber-500 text-white";
  return "bg-emerald-600 text-white";
}

export default function AvailabilityDashboardClient({ rooms }: { rooms: RoomSummary[] }) {
  const [cursor, setCursor] = useState(() => startOfMonth(new Date()));
  const [cache, setCache] = useState<Record<string, RoomMonthData>>({});
  const [loadingSlugs, setLoadingSlugs] = useState<Set<string>>(new Set());
  const [error, setError] = useState<string | null>(null);
  const requestId = useRef(0);

  const monthKey = format(cursor, "yyyy-MM");
  const monthData = cache[monthKey];
  const daysInMonth = eachDayOfInterval({ start: startOfMonth(cursor), end: endOfMonth(cursor) }).map((d) =>
    format(d, "yyyy-MM-dd")
  );

  useEffect(() => {
    // Bump on every month change, cached or not — otherwise a still-running
    // background loop from the month just left behind can keep mutating
    // state (loadingSlugs, cache, error) for a month the user already
    // navigated away from, since its requestId would still match.
    const myRequest = ++requestId.current;
    setError(null);

    if (cache[monthKey]) {
      setLoadingSlugs(new Set()); // clear any stale flags left by an abandoned run for a different month
      return;
    }

    setLoadingSlugs(new Set(rooms.map((r) => r.slug)));

    (async () => {
      for (const room of rooms) {
        if (requestId.current !== myRequest) return; // a newer month was selected — abandon this run
        try {
          const res = await fetch(`/api/availability/calendar?roomSlug=${room.slug}&month=${monthKey}`);
          if (!res.ok) throw new Error();
          const data = await res.json();
          if (requestId.current !== myRequest) return;
          setCache((prev) => ({
            ...prev,
            [monthKey]: { ...(prev[monthKey] ?? {}), [room.slug]: data.days },
          }));
        } catch {
          if (requestId.current !== myRequest) return;
          setError("Some rooms couldn't be loaded — try flipping the month back and forward to retry.");
        } finally {
          if (requestId.current === myRequest) {
            setLoadingSlugs((prev) => {
              const next = new Set(prev);
              next.delete(room.slug);
              return next;
            });
          }
        }
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey]);

  return (
    <main className="min-h-screen bg-beige pt-10 pb-20">
      <div className="container-luxury">
        <div className="flex items-center justify-between mb-2">
          <div className="flex items-center gap-3">
            <CalendarDays size={22} className="text-gold" />
            <h1 className="font-[family-name:var(--font-heading)] text-2xl text-dark tracking-[0.05em] uppercase font-light">
              Room Availability — All Rooms
            </h1>
          </div>
          <Link
            href="/admin/notifications"
            className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted hover:text-gold transition-colors"
          >
            <Bell size={14} />
            Notifications
          </Link>
        </div>
        <p className="text-sm text-muted mb-6">
          Live from Anli, same data as the website — not a separate record. If a room looks open here that
          shouldn&rsquo;t be, the reservation holding it isn&rsquo;t in Anli yet.
        </p>

        <div className="bg-white border border-border p-4 md:p-6">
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

          {error && <p className="text-xs text-red-600 mb-4">{error}</p>}

          <div className="overflow-x-auto">
            <table className="border-collapse w-full">
              <thead>
                <tr>
                  <th className="sticky left-0 bg-white z-10 text-left text-[11px] uppercase tracking-wider text-muted font-medium pr-4 pb-2 min-w-[150px]">
                    Room
                  </th>
                  {daysInMonth.map((d) => (
                    <th key={d} className="text-[10px] text-muted font-medium pb-2 w-8 text-center">
                      {Number(d.split("-")[2])}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {rooms.map((room) => {
                  const days = monthData?.[room.slug];
                  const isLoading = loadingSlugs.has(room.slug);
                  return (
                    <tr key={room.slug} className="border-t border-border">
                      <td className="sticky left-0 bg-white z-10 text-sm text-dark py-2 pr-4 whitespace-nowrap">
                        {room.name}
                      </td>
                      {isLoading && !days ? (
                        <td colSpan={daysInMonth.length} className="py-2">
                          <div className="flex items-center gap-2 text-muted text-xs">
                            <Loader2 size={13} className="animate-spin" /> Loading…
                          </div>
                        </td>
                      ) : (
                        daysInMonth.map((dateStr) => {
                          const day = days?.find((d) => d.date === dateStr);
                          return (
                            <td key={dateStr} className="p-0.5">
                              <div
                                className={`w-7 h-7 flex items-center justify-center text-[11px] font-medium rounded-sm ${cellClasses(day)}`}
                                title={
                                  day?.available == null
                                    ? "Past date or unavailable to check"
                                    : `${dateStr}: ${day.roomsAvailable} room${day.roomsAvailable === 1 ? "" : "s"} available`
                                }
                              >
                                {day?.available == null ? "" : day.roomsAvailable}
                              </div>
                            </td>
                          );
                        })
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="flex flex-wrap items-center gap-5 mt-6 pt-5 border-t border-border text-[11px] text-muted">
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-emerald-600" /> Open (3+ rooms)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-amber-500" /> Low (1–2 rooms)
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-red-600" /> Fully booked
            </span>
            <span className="flex items-center gap-1.5">
              <span className="w-3 h-3 rounded-sm bg-beige-light border border-border" /> Past date / unavailable
            </span>
          </div>
        </div>
      </div>
    </main>
  );
}
