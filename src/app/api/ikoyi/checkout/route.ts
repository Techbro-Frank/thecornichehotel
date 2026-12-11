/**
 * @file POST /api/ikoyi/checkout — Paystack checkout for Ikoyi Apartments
 * @description Creates a pending order for an Ikoyi Apartment (₦300,000/night)
 *   and initializes a Paystack transaction, returning the authorizationUrl
 *   to redirect the guest straight to Paystack. Does not touch Anli PMS.
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { createPendingOrder, markOrderFailed } from "@/lib/orders";
import { initializeTransaction } from "@/lib/paystack";
import { ONLINE_BOOKING_PAUSED, BOOKING_PAUSED_MESSAGE } from "@/lib/booking-pause";

const IKOYI_NIGHTLY_RATE_NAIRA = 300000;

const requestSchema = z.object({
  apartmentName: z.string().min(1).max(120),
  checkIn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  checkOut: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  guest: z.object({
    title: z.string().min(1),
    fullName: z.string().min(2),
    email: z.email(),
    phone: z.string().min(7),
    country: z.string().min(2),
  }),
});

export async function POST(request: NextRequest) {
  if (ONLINE_BOOKING_PAUSED) {
    return NextResponse.json({ error: BOOKING_PAUSED_MESSAGE }, { status: 503 });
  }

  const json = await request.json().catch(() => null);
  const parsed = requestSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Please fill in all required booking details." }, { status: 400 });
  }

  const { apartmentName, checkIn, checkOut, guest } = parsed.data;
  const startMs = new Date(`${checkIn}T00:00:00Z`).getTime();
  const endMs = new Date(`${checkOut}T00:00:00Z`).getTime();
  const nights = Math.round((endMs - startMs) / 86400000);

  if (!Number.isFinite(nights) || nights < 1) {
    return NextResponse.json({ error: "Check-out date must be after check-in date." }, { status: 400 });
  }

  const slug = apartmentName
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");

  const order = await createPendingOrder({
    guestTitle: guest.title,
    guestName: guest.fullName,
    guestEmail: guest.email,
    guestPhone: guest.phone,
    guestCountry: guest.country,
    items: [
      {
        roomSlug: `ikoyi-${slug}`,
        roomName: `Ikoyi — ${apartmentName}`,
        anliRoomTypeId: null,
        checkIn,
        checkOut,
        adults: 2,
        children: 0,
        roomsCount: 1,
        nightlyRate: IKOYI_NIGHTLY_RATE_NAIRA,
        lineTotalNaira: IKOYI_NIGHTLY_RATE_NAIRA * nights,
      },
    ],
  });

  const appBaseUrl = process.env.APP_BASE_URL ?? new URL(request.url).origin;

  try {
    const transaction = await initializeTransaction({
      email: guest.email,
      amountNaira: order.amount_naira,
      reference: order.id,
      callbackUrl: `${appBaseUrl}/booking/confirmation`,
    });

    return NextResponse.json({ authorizationUrl: transaction.authorizationUrl, reference: order.id });
  } catch {
    await markOrderFailed(order.id);
    return NextResponse.json({ error: "Could not start Paystack payment — please try again." }, { status: 502 });
  }
}
