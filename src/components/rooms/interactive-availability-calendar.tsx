"use client";

/**
 * @file InteractiveAvailabilityCalendar — guest-facing, click-to-pick-dates calendar
 * @description Two states shown (Available in green / Unavailable or Blocked in red).
 *   Click an available day to set check-in, click a later day to set check-out;
 *   every night in between is validated against live per-night availability
 *   (including website-only room blocks). Any blocked dates render in red for
 *   the entire start-to-end range and display the admin's block reason below
 *   the calendar grid and on day hover.
 */

import { useEffect, useRef, useState } from "react";
import { addMonths, eachDayOfInterval, endOfMonth, format, getDay, parseISO, startOfMonth, subMonths } from "date-fns";
import { ChevronLeft, ChevronRight, Loader2 } from "lucide-react";
import type { CalendarDay } from "@/app/api/availability/calendar/route";

const WEEKDAY_LABELS = ["S", "M", "T", "W", "T", "F", "S"];

interface BlockedSpan {
  start: string;
  end: string;
  reason: string;
}

function groupBlockedSpans(days: CalendarDay[]): BlockedSpan[] {
  const spans: BlockedSpan[] = [];
  for (const day of days) {
    if (!day.blocked || !day.blockReason) continue;
    const prev = spans[spans.length - 1];
    if (prev && prev.reason === day.blockReason) {
      const prevDay = Number(prev.end.split("-")[2]);
      const curDay = Number(day.date.split("-")[2]);
      if (curDay === prevDay + 1) {
        prev.end = day.date;
        continue;
      }
    }
    spans.push({ start: day.date, end: day.date, reason: day.blockReason });
  }
  return spans;
}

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
      if ((info.roomsAvailable ?? 0) === 0 || !info.available) return;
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
      const reason = dayInfo(blockedNight)?.blockReason;
      setSelectError(
        reason
          ? `Unavailable on those dates (${reason}) — pick an earlier check-out, or a different check-in.`
          : "That stretch crosses an unavailable night — pick an earlier check-out, or a different check-in."
      );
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
  const blockedSpans = monthDays ? groupBlockedSpans(monthDays) : [];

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
            Click an available day to change your check-in.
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
            const isBooked = !isPast && (day.roomsAvailable === 0 || day.available === false);
            const isOpen = !isPast && !isBooked;
            const isPendingStart = pendingStart === day.date;
            // Confirmed range: every night from checkIn up to (excluding) checkOut,
            // never overriding an unavailable/blocked day with gold.
            const inConfirmedRange = !isBooked && day.date >= checkIn && day.date < checkOut;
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
                      ? day.blockReason || "Unavailable / Fully booked"
                      : `${day.roomsAvailable} room${day.roomsAvailable === 1 ? "" : "s"} available`
                }
                className={`aspect-square rounded-sm text-xs font-medium transition-colors flex items-center justify-center
                  ${isPast ? "text-muted/30 cursor-default" : ""}
                  ${isBooked && !pendingStart ? "bg-red-100 text-red-600 cursor-not-allowed" : ""}
                  ${isBooked && pendingStart ? "bg-red-100 text-red-500 hover:bg-red-200 cursor-pointer" : ""}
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

      {blockedSpans.length > 0 && (
        <div className="mt-3 space-y-1.5">
          {blockedSpans.map((span) => (
            <div
              key={`${span.start}-${span.end}-${span.reason}`}
              className="text-xs text-red-700 bg-red-50 border border-red-200 px-3 py-2 rounded-sm"
            >
              <span className="font-medium">
                {span.start === span.end
                  ? format(parseISO(span.start), "MMM d")
                  : `${format(parseISO(span.start), "MMM d")} – ${format(parseISO(span.end), "MMM d")}`}
                :
              </span>{" "}
              {span.reason}
            </div>
          ))}
        </div>
      )}

      {selectError && <p className="text-xs text-red-600 mt-3">{selectError}</p>}

      <div className="flex flex-wrap items-center gap-4 mt-4 pt-4 border-t border-border text-[11px] text-muted">
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-emerald-50 border border-emerald-200" /> Available
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-red-100 border border-red-300" /> Unavailable / Blocked
        </span>
        <span className="flex items-center gap-1.5">
          <span className="w-2.5 h-2.5 rounded-sm bg-gold" /> Your Selected Dates
        </span>
      </div>
    </div>
  );
}
