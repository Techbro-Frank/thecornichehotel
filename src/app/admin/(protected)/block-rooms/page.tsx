/**
 * @file /admin/block-rooms — Server wrapper
 */

import type { Metadata } from "next";
import BlockRoomsClient from "./block-rooms-client";

export const metadata: Metadata = {
  title: "Block Rooms",
  robots: { index: false, follow: false },
};

export default function AdminBlockRoomsPage() {
  return <BlockRoomsClient />;
}
