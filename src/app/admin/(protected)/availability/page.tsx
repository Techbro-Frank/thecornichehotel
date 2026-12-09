/**
 * @file /admin/availability — Server wrapper
 * @description Every physical room x one month, straight from Anli — built
 *   after a guest complaint that the site showed availability that didn't
 *   really exist. Investigation showed the site and Anli were actually in
 *   sync the whole time; the real gap was reservations taken outside the
 *   website not always making it into Anli promptly. Now behind the admin
 *   login (was open to anyone before).
 */

import type { Metadata } from "next";
import AvailabilityDashboardClient from "./availability-dashboard-client";

export const metadata: Metadata = {
  title: "Room Availability",
  robots: { index: false, follow: false },
};

export default function AdminAvailabilityPage() {
  return <AvailabilityDashboardClient />;
}
