"use client";

/**
 * @file BlockRoomsClient — take rooms off sale for a date range
 * @description Submitting creates real Anli hold bookings for the room type
 *   (guest "HOTEL HOLD — Not a Guest") — that's what actually removes them
 *   from sale everywhere (search, calendars, checkout all read Anli's live
 *   availability directly, so nothing else needs to know about the block).
 *   Unblocking cancels those same hold bookings. Reads every Anli room type
 *   directly (not just the 9 marketed on the website), so staff can block
 *   any of them, including ones not yet on the site.
 */

import { useEffect, useState } from "react";
import { Lock, Loader2, Unlock } from "lucide-react";
import { todayISO, addDaysISO } from "@/lib/utils";

interface AnliRoom {
  id: number;
  roomNumber: string;
}

interface AnliRoomType {
  id: number;
  name: string;
  rooms: AnliRoom[];
}

interface RoomBlock {
  id: number;
  room_name: string;
  start_date: string;
  end_date: string;
  rooms_count: number;
  room_numbers: string | null;
  reason: string | null;
  created_by: string;
  status: "active" | "cancelled";
  created_at: string;
}

type Mode = "entire" | "count" | "specific";

const REASON_PRESETS = [
  "Fully Booked / Sold Out",
  "Maintenance",
  "Renovation",
  "Held for a Company / Event",
  "Other",
];

export default function BlockRoomsClient() {
  const [roomTypes, setRoomTypes] = useState<AnliRoomType[] | null>(null);
  const [roomTypeId, setRoomTypeId] = useState<number | null>(null);
  const [startDate, setStartDate] = useState(todayISO());
  const [endDate, setEndDate] = useState(todayISO(1));
  const [mode, setMode] = useState<Mode>("count");
  const [roomsCountInput, setRoomsCountInput] = useState(""); // empty = show placeholder "1"
  const [selectedRoomNumbers, setSelectedRoomNumbers] = useState<Set<string>>(new Set());
  const [reasonCategory, setReasonCategory] = useState(REASON_PRESETS[0]);
  const [reasonNote, setReasonNote] = useState("");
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
      .catch(() => setError("Could not load room types from Anli."));
  }, []);

  function loadBlocks() {
    fetch("/api/admin/blocks")
      .then((res) => (res.ok ? res.json() : Promise.reject()))
      .then((data) => setBlocks(data.blocks))
      .catch(() => setBlocks([]));
  }

  useEffect(loadBlocks, []);

  const selectedType = roomTypes?.find((rt) => rt.id === roomTypeId) ?? null;

  function toggleRoomNumber(roomNumber: string) {
    setSelectedRoomNumbers((prev) => {
      const next = new Set(prev);
      if (next.has(roomNumber)) next.delete(roomNumber);
      else next.add(roomNumber);
      return next;
    });
  }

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
        reasonNote: reasonNote || undefined,
      };
      if (mode === "count") body.roomsCount = Math.max(1, Number(roomsCountInput) || 1);
      if (mode === "specific") body.roomNumbers = Array.from(selectedRoomNumbers);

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
      setSuccess(`Blocked ${data.block.rooms_count} room(s) of ${selectedType?.name} — ${startDate} → ${endDate}.`);
      setRoomsCountInput("");
      setSelectedRoomNumbers(new Set());
      setReasonNote("");
      loadBlocks();
    } catch {
      setError("Could not reach the server — please try again.");
    } finally {
      setSubmitting(false);
    }
  }

  async function handleUnblock(id: number) {
    setCancellingId(id);
    try {
      const res = await fetch(`/api/admin/blocks/${id}`, { method: "DELETE" });
      const data = await res.json().catch(() => ({}));
      if (data.warning) setError(data.warning);
      loadBlocks();
    } finally {
      setCancellingId(null);
    }
  }

  const activeBlocks = (blocks ?? []).filter((b) => b.status === "active");

  return (
    <div>
      <h1 className="font-[family-name:var(--font-heading)] text-2xl text-dark tracking-[0.05em] uppercase font-light mb-1">
        Block Rooms
      </h1>
      <p className="text-sm text-muted mb-4">
        Takes rooms out of sale for a date range — creates a real hold in Anli, so the website, calendars, and
        checkout all respect it immediately, same as any other reservation.
      </p>

      <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded px-3 py-2 mb-6 max-w-2xl">
        <strong>Heads up:</strong> front desk will see these in Anli as &ldquo;DO NOT CHECK IN — HOTEL HOLD&rdquo;
        reservation cards, each with a Check-In button — that button does nothing useful, it&rsquo;s not a real
        guest. Let your team know to ignore any card with that name.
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
                onChange={(e) => {
                  setRoomTypeId(Number(e.target.value));
                  setSelectedRoomNumbers(new Set());
                }}
                className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              >
                {roomTypes.map((rt) => (
                  <option key={rt.id} value={rt.id}>{rt.name} · {rt.rooms.length} room(s)</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col gap-2">
              <label className="label-uppercase text-[11px]" htmlFor="block-reason-category">Show As</label>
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
                  if (endDate <= e.target.value) setEndDate(addDaysISO(e.target.value, 1));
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
                min={addDaysISO(startDate, 1)}
                onChange={(e) => setEndDate(e.target.value)}
                className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label-uppercase text-[11px]">How Many</label>
            <div className="flex flex-col gap-3 border border-border p-4">
              <label className="flex items-center gap-2 text-sm text-dark cursor-pointer">
                <input type="radio" name="mode" checked={mode === "entire"} onChange={() => setMode("entire")} />
                Entire room type — all {selectedType?.rooms.length ?? "—"} room(s)
              </label>

              <label className="flex items-center gap-2 text-sm text-dark cursor-pointer">
                <input type="radio" name="mode" checked={mode === "count"} onChange={() => setMode("count")} />
                A number of rooms (Anli assigns which)
              </label>
              {mode === "count" && (
                <input
                  type="number"
                  min={1}
                  max={selectedType?.rooms.length ?? 50}
                  placeholder="1"
                  value={roomsCountInput}
                  onChange={(e) => setRoomsCountInput(e.target.value)}
                  className="ml-6 w-32 px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                />
              )}

              <label className="flex items-center gap-2 text-sm text-dark cursor-pointer">
                <input type="radio" name="mode" checked={mode === "specific"} onChange={() => setMode("specific")} />
                Specific rooms
              </label>
              {mode === "specific" && selectedType && (
                <div className="ml-6 flex flex-wrap gap-2">
                  {selectedType.rooms.map((r) => (
                    <label
                      key={r.id}
                      className={`px-3 py-1.5 text-xs border cursor-pointer transition-colors ${
                        selectedRoomNumbers.has(r.roomNumber)
                          ? "bg-dark text-white border-dark"
                          : "bg-white text-dark border-border hover:border-gold"
                      }`}
                    >
                      <input
                        type="checkbox"
                        className="sr-only"
                        checked={selectedRoomNumbers.has(r.roomNumber)}
                        onChange={() => toggleRoomNumber(r.roomNumber)}
                      />
                      {r.roomNumber}
                    </label>
                  ))}
                </div>
              )}
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label-uppercase text-[11px]" htmlFor="block-reason-note">Note (optional, for your own records)</label>
            <input
              id="block-reason-note"
              type="text"
              value={reasonNote}
              onChange={(e) => setReasonNote(e.target.value)}
              placeholder="e.g. Burst pipe in bathroom, held for Adeyemi wedding"
              className="w-full px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
            />
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}
          {success && <p className="text-xs text-emerald-700">{success}</p>}

          <button type="submit" disabled={submitting} className="btn-primary w-full !py-3 disabled:opacity-60">
            <span className="flex items-center justify-center gap-2">
              <Lock size={15} />
              {submitting ? "Blocking…" : "Block Rooms"}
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
                <th className="px-4 py-3 whitespace-nowrap">Dates</th>
                <th className="px-4 py-3 whitespace-nowrap">Rooms</th>
                <th className="px-4 py-3 whitespace-nowrap">Shown As</th>
                <th className="px-4 py-3 whitespace-nowrap">Blocked By</th>
                <th className="px-4 py-3 whitespace-nowrap">Created</th>
                <th className="px-4 py-3 whitespace-nowrap"></th>
              </tr>
            </thead>
            <tbody>
              {activeBlocks.map((b) => {
                const specificRooms: string[] = b.room_numbers ? JSON.parse(b.room_numbers) : [];
                return (
                  <tr key={b.id} className="border-b border-border last:border-0">
                    <td className="px-4 py-3 whitespace-nowrap">{b.room_name}</td>
                    <td className="px-4 py-3 whitespace-nowrap">{b.start_date} → {b.end_date}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {b.rooms_count}
                      {specificRooms.length > 0 ? ` (${specificRooms.join(", ")})` : ""}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted">{b.reason ?? "—"}</td>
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
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
