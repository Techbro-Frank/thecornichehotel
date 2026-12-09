/**
 * @file Rooms & Suites Page — Server wrapper
 * @description Reads the full room catalogue (photos, pricing, specs) from
 *   the shared rooms-data module. On this overview page (where no dates are
 *   picked yet), a room's CTA only turns from "Book Now" into the admin's
 *   block reason when the entire room type is explicitly blocked for today
 *   in /admin/block-rooms (pure website override). Date-specific ANLI
 *   availability is checked once the guest picks dates on /book or /rooms/[slug].
 */

import type { Metadata } from "next";
import { connection } from "next/server";
import { getAllRooms, getEffectiveRoomTypeId } from "@/lib/rooms-data";
import { BLOCK_ALL_SENTINEL, listActiveBlocksInMonth } from "@/lib/room-blocks";
import { todayISO } from "@/lib/utils";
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
  const today = todayISO();

  const activeTodayBlocks = await listActiveBlocksInMonth(today, today);

  const soldOutBySlug: Record<string, boolean> = {};
  const blockReasonBySlug: Record<string, string> = {};

  for (const room of rooms) {
    const roomTypeId = getEffectiveRoomTypeId(room.slug);
    if (roomTypeId == null) continue;

    const fullBlock = activeTodayBlocks.find(
      (b) => b.anli_room_type_id === roomTypeId && Number(b.rooms_count) >= BLOCK_ALL_SENTINEL
    );
    if (fullBlock) {
      soldOutBySlug[room.slug] = true;
      if (fullBlock.reason?.trim()) {
        blockReasonBySlug[room.slug] = fullBlock.reason.trim();
      }
    }
  }

  return <RoomsClient rooms={rooms} soldOutBySlug={soldOutBySlug} blockReasonBySlug={blockReasonBySlug} />;
}
