"use client";

/**
 * @file InteractiveAvailabilityCalendar — guest-facing, click-to-pick-dates calendar
 * @description Guest-facing replacement for the old read-only dot calendar.
 *   Only two states shown (Available / Fully Booked) — a third "low" tier
 *   just confused guests who only need a yes/no answer. Click a day to set
 *   check-in, click a later day to set check-out; the range in between is
 *   validated against real per-night availability (same /api/availability/calendar
 *   data already used elsewhere) before it's accepted, so a guest can never
 *   select a stay that crosses a fully booked night. Always visible on the
 *   room page — no toggle to find it behind.
 */

import { useEffect, useRef, useState } from "react";
import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, parseISO, startOfMonth, subMonths } from "date-fns";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import type { CalendarDay } from "@/app/api/availability/calendar/route";

const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

export default function InteractiveAvailabilityCalendar({
  roomSlug,
  checkIn,
  checkOut,
  onSelectRange,
}: {
  roomSlug: string;
  checkIn: string;
  checkOut: string;
  onSelectRange: (checkIn: string, checkOut: string) => void;
}) {
  const [cursor, setCursor] = useState(() => startOfMonth(parseISO(checkIn)));
  const [cache, setCache] = useState<Record<string, CalendarDay[]>>({});
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [pendingStart, setPendingStart] = useState<string | null>(null);
  const [selectError, setSelectError] = useState<string | null>(null);
  const requestId = useRef(0);

  const monthKey = format(cursor, "yyyy-MM");
  const monthDays = cache[monthKey];

  useEffect(() => {
    if (cache[monthKey]) return;
    const myRequest = ++requestId.current;
    setLoading(true);
    setLoadError(null);
    fetch(`/api/availability/calendar?roomSlug=${roomSlug}&month=${monthKey}`)
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => {
        if (requestId.current !== myRequest) return;
        setCache((prev) => ({ ...prev, [monthKey]: data.days }));
      })
      .catch(() => {
        if (requestId.current === myRequest) setLoadError("Could not load this month — try again.");
      })
      .finally(() => {
        if (requestId.current === myRequest) setLoading(false);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [monthKey, roomSlug]);

  function dayInfo(dateStr: string): CalendarDay | undefined {
    for (const list of Object.values(cache)) {
      const found = list.find((d) => d.date === dateStr);
      if (found) return found;
    }
    return undefined;
  }

  function isNightOpen(dateStr: string): boolean {
    const info = dayInfo(dateStr);
    return info != null && info.available === true && (info.roomsAvailable ?? 0) > 0;
  }

  function handleDayClick(dateStr: string) {
    const info = dayInfo(dateStr);
    if (!info || info.available == null) return; // past or unchecked — not clickable

    // No check-in chosen yet, or restarting from an earlier/equal day — either way,
    // the day being clicked must itself be a bookable night to serve as check-in.
    if (!pendingStart || dateStr <= pendingStart) {
      if ((info.roomsAvailable ?? 0) === 0) return;
      setPendingStart(dateStr);
      setSelectError(null);
      return;
    }

    // Picking check-out: the check-out day itself doesn't need to be open (the guest
    // leaves that morning) — only every night strictly between check-in and check-out does.
    const nights = eachDayOfInterval({ start: parseISO(pendingStart), end: parseISO(dateStr) })
      .slice(0, -1)
      .map((d) => format(d, "yyyy-MM-dd"));
    const blockedNight = nights.find((n) => !isNightOpen(n));
    if (blockedNight) {
      setSelectError("That stretch crosses a fully booked night — pick an earlier check-out, or a different check-in.");
      return;
    }

    onSelectRange(pendingStart, dateStr);
    setPendingStart(null);
    setSelectError(null);
  }

  const daysInMonth = eachDayOfInterval({ start: startOfMonth(cursor), end: endOfMonth(cursor) }).map((d) =>
    format(d, "yyyy-MM-dd")
  );
  const leadingBlanks = daysInMonth.length > 0 ? getDay(parseISO(daysInMonth[0])) : 0;

  return (
    <div className="bg-white border border-border p-5">
      <div className="flex items-center justify-between mb-4">
        <button
          type="button"
          onClick={() => setCursor((c) => subMonths(c, 1))}
          className="p-1.5 text-muted hover:text-gold transition-colors"
          aria-label="Previous month"
        >
          <ChevronLeft size={16} />
        </button>
        <p className="text-sm font-medium text-dark">{format(cursor, "MMMM yyyy")}</p>
        <button
          type="button"
          onClick={() => setCursor((c) => addMonths(c, 1))}
          className="p-1.5 text-muted hover:text-gold transition-colors"
          aria-label="Next month"
        >
          <ChevronRight size={16} />
        </button>
      </div>

      <p className="text-xs text-muted mb-3">
        {pendingStart ? (
          <>Check-in set to <span className="text-dark font-medium">{format(parseISO(pendingStart), "MMM d, yyyy")}</span> — now click your check-out date.</>
        ) : checkIn && checkOut ? (
          <>
            Selected: <span className="text-dark font-medium">{format(parseISO(checkIn), "MMM d")} → {format(parseISO(checkOut), "MMM d, yyyy")}</span>.
            Click a day to change your check-in.
          </>
        ) : (
          "Click a day to set check-in, then another to set check-out."
        )}
      </p>

      <div className="grid grid-cols-7 gap-1 text-center text-[10px] text-muted mb-2">
        {WEEKDAY_LABELS.map((d, i) => (
          <span key={i}>{d}</span>
        ))}
      </div>

      {loading && !monthDays && (
        <div className="flex items-center justify-center py-10">
          <Loader2 size={20} className="text-gold animate-spin" />
        </div>
      )}

      {loadError && <p className="text-xs text-red-600 text-center py-6">{loadError}</p>}

      {monthDays && (
        <div className="grid grid-cols-7 gap-1">
          {Array.from({ length: leadingBlanks }).map((_, i) => (
            <span key={`blank-${i}`} />
          ))}
          {monthDays.map((day) => {
            const isPast = day.available == null;
            const isBooked = !isPast && day.roomsAvailable === 0;
            const isOpen = !isPast && !isBooked;
            const isPendingStart = pendingStart === day.date;
            // Confirmed range: every night from checkIn up to (excluding) checkOut.
            const inConfirmedRange = day.date >= checkIn && day.date < checkOut;
            const dayNum = Number(day.date.split("-")[2]);

            return (
              <button
                key={day.date}
                type="button"
                disabled={isPast || (isBooked && !pendingStart)}
                onClick={() => handleDayClick(day.date)}
                title={
                  isPast
                    ? "Not bookable"
                    : isBooked
                      ? "Fully booked"
                      : `${day.roomsAvailable} room${day.roomsAvailable === 1 ? "" : "s"} available`
                }
                className={`aspect-square rounded-sm text-xs font-medium transition-colors flex items-center justify-center
                  ${isPast ? "text-muted/30 cursor-default" : ""}
                  ${isBooked && !pendingStart ? "bg-red-50 text-red-300 cursor-not-allowed" : ""}
                  ${isBooked && pendingStart ? "bg-red-50 text-red-400 hover:bg-red-100 cursor-pointer" : ""}
                  ${isOpen && !inConfirmedRange && !isPendingStart ? "bg-emerald-50 text-emerald-800 hover:bg-emerald-100 cursor-pointer" : ""}
                  ${isPendingStart ? "bg-white text-dark ring-2 ring-gold font-semibold" : ""}
                  ${inConfirmedRange ? "bg-gold text-dark font-semibold" : ""}
                `}
              >
                {dayNum}
              </button>
            );
          })}
        </div>
      )}

      {selectError && <p className="text-xs text-red-600 mt-3">{selectError}</p>}

      <div className="flex flex-wrap items-center gap-4 mt-4 pt-4 border-t border-border text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-50 border border-emerald-200" /> Available
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-50 border border-red-200" /> Fully Booked
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-gold" /> Your Selected Dates
        </span>
      </div>
    </div>
  );
}
