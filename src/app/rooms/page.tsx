/**
 * @file Rooms & Suites Page — Server wrapper
 * @description Reads the full room catalogue (photos, pricing, specs) from
 *   the shared rooms-data module and hands it to the client component that
 *   renders the interactive grid. Exports page metadata — this file must
 *   stay a Server Component for that (metadata can't be exported alongside
 *   "use client").
 *
 *   Also checks today -> tomorrow live availability for every room (same
 *   default range used everywhere else in the app) so "Book Now" can turn
 *   into "Fully Booked" here instead of always showing regardless of
 *   whether the room is actually sellable right now. This page has no date
 *   picker of its own, so "today -> tomorrow" is the one range it can
 *   meaningfully check without one — a block or real booking that only
 *   covers later dates correctly leaves this showing "Book Now" (today
 *   itself is still open); it's only "Fully Booked" when today specifically
 *   has zero rooms left, same logic as a guest would see if they searched
 *   with no dates changed.
 */

import type { Metadata } from "next";
import { getAllRooms, getEffectiveRoomTypeId } from "@/lib/rooms-data";
import { getLiveAvailability, ChannelManagerError } from "@/lib/channel-manager";
import { todayISO, addDaysISO } from "@/lib/utils";
import RoomsClient from "./rooms-client";

const description =
  "Explore all 9 room types at The Corniche Hotel, Lekki — from the Standard Room (from ₦120,000/night) to the Presidential Suite.";
const ogImage = "/images/Standard%20Room/IMG_8013.jpg";

export const metadata: Metadata = {
  title: "Rooms & Suites",
  description,
  alternates: { canonical: "/rooms" },
  openGraph: { title: "Rooms & Suites", description, url: "/rooms", images: [ogImage] },
  twitter: { images: [ogImage] },
};

export default async function RoomsPage() {
  const rooms = getAllRooms();
  const checkIn = todayISO();
  const checkOut = addDaysISO(checkIn, 1);

  const soldOutBySlug: Record<string, boolean> = {};
  await Promise.all(
    rooms.map(async (room) => {
      const roomTypeId = getEffectiveRoomTypeId(room.slug);
      if (roomTypeId == null) return;
      try {
        const live = await getLiveAvailability({ roomTypeId, checkInDate: checkIn, checkOutDate: checkOut });
        const match = live.roomTypes.find((rt) => rt.roomTypeId === roomTypeId) ?? live.roomTypes[0];
        soldOutBySlug[room.slug] = match?.roomsAvailable === 0;
      } catch (err) {
        if (!(err instanceof ChannelManagerError)) throw err;
        // Anli unreachable for this room right now — don't block the whole page, just show "Book Now" as normal.
      }
    })
  );

  return <RoomsClient rooms={rooms} soldOutBySlug={soldOutBySlug} />;
}
