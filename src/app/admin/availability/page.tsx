/**
 * @file /admin/availability — Server wrapper
 * @description All-rooms, one-month occupancy grid for staff — built after a
 *   guest complaint that the site showed availability that didn't really
 *   exist. Investigation showed the site and Anli were actually in sync the
 *   whole time (verified directly against Anli's own data); the real gap was
 *   reservations taken outside the website (phone/walk-in/manager) not
 *   always making it into Anli promptly. This page gives staff one place to
 *   see exactly what Anli currently shows for every room at a glance, so a
 *   gap like that is obvious immediately instead of surfacing as a guest
 *   complaint. Not linked from public nav. No login yet — same caveat as
 *   /admin/notifications: add real access control before this is ever
 *   exposed beyond localhost.
 */

import type { Metadata } from "next";
import { getAllRooms } from "@/lib/rooms-data";
import AvailabilityDashboardClient from "./availability-dashboard-client";

export const metadata: Metadata = {
  title: "Room Availability — All Rooms",
  robots: { index: false, follow: false },
};

export default function AdminAvailabilityPage() {
  const rooms = getAllRooms().map((r) => ({ slug: r.slug, name: r.name }));
  return <AvailabilityDashboardClient rooms={rooms} />;
}
