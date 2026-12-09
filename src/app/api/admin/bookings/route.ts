/**
 * @file GET /api/admin/bookings — full booking history for the admin panel
 */

import { NextResponse } from "next/server";
import { getAdminSession } from "@/lib/admin-auth";
import { getAllOrders } from "@/lib/orders";

export async function GET() {
  const session = await getAdminSession();
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const orders = await getAllOrders();
  return NextResponse.json({ orders });
}
