/**
 * @file Rooms & Suites Page — Server wrapper
 * @description Reads the full room catalogue (photos, pricing, specs) from
 *   the shared rooms-data module and checks today -> tomorrow live
 *   availability (combined with website-only room blocks) per room so
 *   "Book Now" shows the block reason or "Fully Booked" when unavailable.
 */

import type { Metadata } from "next";
import { connection } from "next/server";
import { getAllRooms, getEffectiveRoomTypeId } from "@/lib/rooms-data";
import { getLiveAvailability, ChannelManagerError } from "@/lib/channel-manager";
import { BLOCK_ALL_SENTINEL, getRangeBlockSummary } from "@/lib/room-blocks";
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
  await connection();
  const rooms = getAllRooms();
  const checkIn = todayISO();
  const checkOut = addDaysISO(checkIn, 1);

  const soldOutBySlug: Record<string, boolean> = {};
  const blockReasonBySlug: Record<string, string> = {};

  await Promise.all(
    rooms.map(async (room) => {
      const roomTypeId = getEffectiveRoomTypeId(room.slug);
      if (roomTypeId == null) return;

      const blockSummary = await getRangeBlockSummary(roomTypeId, checkIn, checkOut);

      try {
        const live = await getLiveAvailability({ roomTypeId, checkInDate: checkIn, checkOutDate: checkOut });
        const match = live.roomTypes.find((rt) => rt.roomTypeId === roomTypeId) ?? live.roomTypes[0];
        const effectiveAvailable = Math.max(0, (match?.roomsAvailable ?? 0) - blockSummary.maxBlockedUnits);
        soldOutBySlug[room.slug] = effectiveAvailable === 0;
        if (effectiveAvailable === 0 && blockSummary.maxBlockedUnits > 0 && blockSummary.reasons.length > 0) {
          blockReasonBySlug[room.slug] = blockSummary.reasons.join(" · ");
        }
      } catch (err) {
        if (!(err instanceof ChannelManagerError)) throw err;
        if (blockSummary.maxBlockedUnits >= BLOCK_ALL_SENTINEL) {
          soldOutBySlug[room.slug] = true;
          if (blockSummary.reasons.length > 0) {
            blockReasonBySlug[room.slug] = blockSummary.reasons.join(" · ");
          }
        }
      }
    })
  );

  return <RoomsClient rooms={rooms} soldOutBySlug={soldOutBySlug} blockReasonBySlug={blockReasonBySlug} />;
}
