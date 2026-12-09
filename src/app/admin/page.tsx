/**
 * @file /admin — redirects to bookings (if logged in) or login (if not)
 */

import { redirect } from "next/navigation";
import { getAdminSession } from "@/lib/admin-auth";

export default async function AdminRootPage() {
  const session = await getAdminSession();
  redirect(session ? "/admin/bookings" : "/admin/login");
}
