"use client";

/**
 * @file BlockRoomsClient — take rooms off sale on the website for a date range
 * @description Pure website-side override: never writes to Anli and never
 *   touches Ikoyi Apartments. Blocking a room type removes those units from
 *   website availability, calendars, and checkout for every date from
 *   startDate through endDate (inclusive), and displays the chosen reason to
 *   website guests.
 */

import { useEffect, useState } from "react";
import { Lock, Loader2, Unlock } from "lucide-react";
import { todayISO } from "@/lib/utils";

const BLOCK_ALL_SENTINEL = 999;

interface WebsiteRoomType {
  id: number;
  slug: string;
  name: string;
  totalRooms: number | null;
}

interface RoomBlock {
  id: number;
  room_name: string;
  start_date: string;
  end_date: string;
  rooms_count: number;
  reason: string | null;
  internal_note: string | null;
  created_by: string;
  status: "active" | "cancelled";
  created_at: string;
}

type Mode = "entire" | "count";

const REASON_PRESETS = [
  "Fully Booked / Sold Out",
  "Maintenance",
  "Renovation",
  "Held for a Company / Event",
  "Other",
];

export default function BlockRoomsClient() {
  const [roomTypes, setRoomTypes] = useState<WebsiteRoomType[] | null>(null);
  const [roomTypeId, setRoomTypeId] = useState<number | null>(null);
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO());
  const [mode, setMode] = useState<Mode>("entire");
  const [roomsCountInput, setRoomsCountInput] = useState(""); // empty = placeholder "1"
  const [reasonCategory, setReasonCategory] = useState(REASON_PRESETS[0]);
  const [customReason, setCustomReason] = useState("");
  const [internalNote, setInternalNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const [blocks, setBlocks] = useState<RoomBlock[] | null>(null);
  const [cancellingId, setCancellingId] = useState<number | null>(null);

  useEffect(() => {
    fetch("/api/admin/room-types")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => {
        setRoomTypes(data.roomTypes);
        if (data.roomTypes[0]) setRoomTypeId(data.roomTypes[0].id);
      })
      .catch(() => setError("Could not load room types."));
  }, []);

  function loadBlocks() {
    fetch("/api/admin/blocks")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setBlocks(data.blocks))
      .catch(() => setBlocks([]));
  }

  useEffect(loadBlocks, []);

  const selectedType = roomTypes?.find((rt) => rt.id === roomTypeId) ?? null;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!roomTypeId) return;
    setSubmitting(true);
    setError(null);
    setSuccess(null);
    try {
      const body: Record<string, unknown> = {
        roomTypeId,
        startDate,
        endDate,
        mode,
        reasonCategory,
        customReason: reasonCategory === "Other" ? customReason : undefined,
        internalNote: internalNote || undefined,
      };
      if (mode === "count") body.roomsCount = Math.max(1, Number(roomsCountInput) || 1);

      const res = await fetch("/api/admin/blocks", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not create the block.");
        return;
      }
      const qtyLabel =
        data.block.rooms_count >= BLOCK_ALL_SENTINEL ? "all rooms" : `${data.block.rooms_count} room(s)`;
      setSuccess(`Blocked ${qtyLabel} of ${selectedType?.name} on the website — ${startDate} to ${endDate} (inclusive).`);
      setRoomsCountInput("");
      setCustomReason("");
      setInternalNote("");
      loadBlocks();
    } catch {
      setError("Could not reach the server — please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnblock(id: number) {
    setCancellingId(id);
    setError(null);
    try {
      const res = await fetch(`/api/admin/blocks/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        setError(data.error ?? "Could not remove block.");
      }
      loadBlocks();
    } finally {
      setCancellingId(null);
    }
  }

  const activeBlocks = (blocks ?? []).filter((b) => b.status === "active");

  return (
    <div>
      <h1 className="font-[family-name:var(--font-heading)] text-2xl text-dark tracking-[0.05em] uppercase font-light mb-1">
        Block Rooms (Website Only)
      </h1>
      <p className="text-sm text-muted mb-6 max-w-2xl">
        Stops website guests from booking a room type for the selected dates and shows your reason on the site.
        Never touches Anli, front-desk reservations, or Ikoyi Apartments.
      </p>

      {!roomTypes && !error && (
        <div className="flex items-center justify-center py-10">
          <Loader2 size={20} className="text-gold animate-spin" />
        </div>
      )}

      {roomTypes && (
        <form onSubmit={handleSubmit} className="bg-white border border-border p-6 space-y-5 mb-8 max-w-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="flex flex-col gap-2">
              <label className="label-uppercase text-[11px]" htmlFor="block-room-type">Room Type</label>
              <select
                id="block-room-type"
                value={roomTypeId ?? ""}
                onChange={(e) => setRoomTypeId(Number(e.target.value))}
                className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              >
                {roomTypes.map((rt) => (
                  <option key={rt.id} value={rt.id}>
                    {rt.name}{rt.totalRooms != null ? ` · ${rt.totalRooms} room(s)` : ""}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label className="label-uppercase text-[11px]" htmlFor="block-reason-category">
                Reason (Shown on Website)
              </label>
              <select
                id="block-reason-category"
                value={reasonCategory}
                onChange={(e) => setReasonCategory(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              >
                {REASON_PRESETS.map((r) => (
                  <option key={r} value={r}>{r}</option>
                ))}
              </select>
            </div>
          </div>

          {reasonCategory === "Other" && (
            <div className="flex flex-col gap-2">
              <label className="label-uppercase text-[11px]" htmlFor="block-custom-reason">
                Custom Reason (Shown to Website Guests)
              </label>
              <input
                id="block-custom-reason"
                type="text"
                required
                value={customReason}
                onChange={(e) => setCustomReason(e.target.value)}
                placeholder="e.g. Closed for private event"
                className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              />
            </div>
          )}

          <div>
            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-col gap-2">
                <label className="label-uppercase text-[11px]" htmlFor="block-start">Start Date</label>
                <input
                  id="block-start"
                  type="date"
                  value={startDate}
                  min={todayISO()}
                  onChange={(e) => {
                    setStartDate(e.target.value);
                    if (endDate < e.target.value) setEndDate(e.target.value);
                  }}
                  className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                />
              </div>
              <div className="flex flex-col gap-2">
                <label className="label-uppercase text-[11px]" htmlFor="block-end">End Date</label>
                <input
                  id="block-end"
                  type="date"
                  value={endDate}
                  min={startDate}
                  onChange={(e) => setEndDate(e.target.value)}
                  className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                />
              </div>
            </div>
            <p className="text-[11px] text-muted mt-1.5">
              Both dates are inclusive — e.g. 11th to 31st blocks every day from the 11th through the 31st in red on the calendar.
            </p>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label-uppercase text-[11px]">How Many</label>
            <div className="flex flex-col gap-3 border border-border p-4">
              <label className="flex items-center gap-2 text-sm text-dark cursor-pointer">
                <input type="radio" name="mode" checked={mode === "entire"} onChange={() => setMode("entire")} />
                Entire room type — block all{selectedType?.totalRooms != null ? ` ${selectedType.totalRooms}` : ""} room(s) on the website
              </label>

              <label className="flex items-center gap-2 text-sm text-dark cursor-pointer">
                <input type="radio" name="mode" checked={mode === "count"} onChange={() => setMode("count")} />
                A number of rooms (reduces website availability by this count)
              </label>
              {mode === "count" && (
                <input
                  type="number"
                  min={1}
                  max={selectedType?.totalRooms ?? 50}
                  placeholder="1"
                  value={roomsCountInput}
                  onChange={(e) => setRoomsCountInput(e.target.value)}
                  className="ml-6 w-32 px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                />
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label-uppercase text-[11px]" htmlFor="block-internal-note">
              Internal Note (optional, staff only — not shown to guests)
            </label>
            <input
              id="block-internal-note"
              type="text"
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="e.g. Burst pipe in bathroom, held for Adeyemi wedding"
              className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
            />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
          {success && <p className="text-xs text-emerald-700">{success}</p>}

          <button type="submit" disabled={submitting} className="btn-primary w-full !py-3 disabled:opacity-60">
            <span className="flex items-center justify-center gap-2">
              <Lock size={15} />
              {submitting ? "Blocking…" : "Block Rooms on Website"}
            </span>
          </button>
        </form>
      )}

      <h2 className="text-sm font-medium uppercase tracking-wider text-muted mb-3">Active Blocks</h2>

      {!blocks && (
        <div className="flex items-center justify-center py-10">
          <Loader2 size={20} className="text-gold animate-spin" />
        </div>
      )}

      {blocks && activeBlocks.length === 0 && <p className="text-sm text-muted">No active blocks.</p>}

      {activeBlocks.length > 0 && (
        <div className="bg-white border border-border overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted">
                <th className="px-4 py-3 whitespace-nowrap">Room</th>
                <th className="px-4 py-3 whitespace-nowrap">Blocked Dates (Inclusive)</th>
                <th className="px-4 py-3 whitespace-nowrap">Rooms</th>
                <th className="px-4 py-3 whitespace-nowrap">Shown on Website</th>
                <th className="px-4 py-3 whitespace-nowrap">Internal Note</th>
                <th className="px-4 py-3 whitespace-nowrap">Blocked By</th>
                <th className="px-4 py-3 whitespace-nowrap">Created</th>
                <th className="px-4 py-3 whitespace-nowrap"></th>
              </tr>
            </thead>
            <tbody>
              {activeBlocks.map((b) => (
                <tr key={b.id} className="border-b border-border last:border-0">
                  <td className="px-4 py-3 whitespace-nowrap">{b.room_name}</td>
                  <td className="px-4 py-3 whitespace-nowrap">{b.start_date} → {b.end_date}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    {b.rooms_count >= BLOCK_ALL_SENTINEL ? "All rooms" : b.rooms_count}
                  </td>
                  <td className="px-4 py-3 whitespace-nowrap text-dark">{b.reason ?? "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted">{b.internal_note ?? "—"}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted">{b.created_by}</td>
                  <td className="px-4 py-3 whitespace-nowrap text-xs text-muted">{b.created_at}</td>
                  <td className="px-4 py-3 whitespace-nowrap">
                    <button
                      type="button"
                      onClick={() => handleUnblock(b.id)}
                      disabled={cancellingId === b.id}
                      className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted hover:text-gold transition-colors disabled:opacity-50"
                    >
                      <Unlock size={13} />
                      {cancellingId === b.id ? "Unblocking…" : "Unblock"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
