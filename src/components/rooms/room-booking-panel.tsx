/**
 * @file RoomBookingPanel — inline check-availability + Add to Cart for one room
 * @description Lets a guest book this specific room without leaving its page,
 *   instead of only being able to search from the central /book page. Calls
 *   the same /api/availability proxy, scoped to this room via roomSlug. Dates
 *   are picked straight off the interactive calendar (click check-in, click
 *   check-out) rather than typed into date inputs — always visible, not
 *   behind a toggle, and availability is re-checked automatically the
 *   moment a valid range is picked, so "Add to Cart" shows up right away.
 */

"use client";

import { useEffect, useState } from "react";
import { Users, Baby, BedDouble, ShoppingBag, Check } from "lucide-react";
import StepperCounter from "@/components/shared/stepper-counter";
import InteractiveAvailabilityCalendar from "@/components/rooms/interactive-availability-calendar";
import { useCart } from "@/contexts/cart-context";
import { todayISO } from "@/lib/utils";
import type { RoomDetails } from "@/lib/rooms-data";
import type { AvailabilityResult } from "@/app/api/availability/route";

export default function RoomBookingPanel({ room }: { room: RoomDetails }) {
  const { addItem } = useCart();
  const [checkIn, setCheckIn] = useState(todayISO());
  const [checkOut, setCheckOut] = useState(todayISO(1));
  const [adults, setAdults] = useState(1);
  const [children, setChildren] = useState(0);
  const [roomsCount, setRoomsCount] = useState(1);

  const [result, setResult] = useState<AvailabilityResult | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [added, setAdded] = useState(false);

  async function checkAvailability(forCheckIn: string, forCheckOut: string) {
    setLoading(true);
    setError(null);
    setResult(null);
    try {
      const qs = new URLSearchParams({ checkIn: forCheckIn, checkOut: forCheckOut, roomSlug: room.slug });
      const res = await fetch(`/api/availability?${qs.toString()}`);
      if (!res.ok) throw new Error();
      const data = await res.json();
      setResult(data.rooms[0] ?? null);
    } catch {
      setError("Could not check availability — please try again.");
    } finally {
      setLoading(false);
    }
  }

  // Check the default (today -> tomorrow) range immediately, so the panel
  // already shows real pricing/availability before the guest touches the
  // calendar at all — matches it also auto-checking on every later pick.
  useEffect(() => {
    checkAvailability(checkIn, checkOut);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function handleSelectRange(newCheckIn: string, newCheckOut: string) {
    setCheckIn(newCheckIn);
    setCheckOut(newCheckOut);
    checkAvailability(newCheckIn, newCheckOut);
  }

  const soldOut = result?.configured && result.roomsAvailable === 0;
  const exceedsAvailable = result?.configured && result.roomsAvailable != null && roomsCount > result.roomsAvailable;
  const canAddToCart =
    result?.configured && !soldOut && !exceedsAvailable && result.roomTypeId != null && result.nightlyRate != null && result.totalPrice != null;

  function handleAddToCart() {
    if (!canAddToCart || !result) return;
    addItem({
      roomSlug: room.slug,
      roomName: room.name,
      image: room.images[0] ?? null,
      checkIn,
      checkOut,
      adults,
      children,
      roomsCount,
      roomTypeId: result.roomTypeId!,
      nightlyRate: result.nightlyRate!,
      totalPrice: result.totalPrice!,
    });
    setAdded(true);
    setTimeout(() => setAdded(false), 2000);
  }

  return (
    <div className="space-y-4">
      <div className="bg-white border border-border p-6">
        <p className="label-uppercase mb-2">Rate</p>
        <p className="font-[family-name:var(--font-heading)] text-2xl text-dark mb-5">{room.price}</p>

        <div className="space-y-4">
          <StepperCounter label="Adults" icon={Users} value={adults} min={1} max={room.maxAdults} onChange={setAdults} />
          <StepperCounter label="Children" icon={Baby} value={children} min={0} max={room.maxChildren} onChange={setChildren} />
          <StepperCounter
            label="Rooms"
            icon={BedDouble}
            value={roomsCount}
            min={1}
            max={9}
            onChange={(v) => {
              setRoomsCount(v);
              if (result) checkAvailability(checkIn, checkOut);
            }}
          />

          {error && <p className="text-xs text-red-600">{error}</p>}

          {loading && <p className="text-xs text-muted">Checking availability…</p>}

          {result && (
            <div className="pt-4 border-t border-border">
              {result.configured ? (
                <>
                  <div className="flex items-center justify-between mb-3 text-sm gap-3">
                    <span className={soldOut ? "text-red-600 font-medium" : "text-emerald-700"}>
                      {soldOut
                        ? (result.blockReason || "Fully booked for these dates")
                        : `${result.roomsAvailable} room${result.roomsAvailable === 1 ? "" : "s"} available`}
                    </span>
                    {!soldOut && result.totalPrice != null && (
                      <span className="font-medium text-dark whitespace-nowrap">₦{result.totalPrice.toLocaleString()} total</span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={handleAddToCart}
                    disabled={!canAddToCart}
                    className="btn-primary w-full disabled:opacity-50 disabled:cursor-not-allowed"
                  >
                    <span className="flex items-center justify-center gap-2">
                      {added ? <Check size={15} /> : <ShoppingBag size={15} />}
                      {added ? "Added to Cart" : exceedsAvailable ? "Not Enough Rooms" : "Add to Cart"}
                    </span>
                  </button>
                </>
              ) : (
                <p className="text-xs text-muted">
                  {result.paused
                    ? "Online booking is temporarily unavailable. Please call or WhatsApp 0903 460 0000 to book."
                    : "Live availability isn\u2019t connected for this room yet — contact us to book directly."}
                </p>
              )}
            </div>
          )}
        </div>
      </div>

      <InteractiveAvailabilityCalendar
        roomSlug={room.slug}
        checkIn={checkIn}
        checkOut={checkOut}
        onSelectRange={handleSelectRange}
      />
    </div>
  );
}
