/**
 * @file /admin/bookings — Server wrapper
 */

import type { Metadata } from "next";
import BookingsClient from "./bookings-client";

export const metadata: Metadata = {
  title: "Bookings",
  robots: { index: false, follow: false },
};

export default function AdminBookingsPage() {
  return <BookingsClient />;
}
