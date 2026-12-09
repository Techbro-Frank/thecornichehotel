/**
 * @file Online-booking pause switch
 * @description When paused, the website stops selling hotel rooms: searches
 *   and calendars show no bookable availability, and checkout refuses new
 *   orders, so guests are sent to phone/WhatsApp instead. Added after two
 *   double bookings in Dec 2026 while the cause is investigated.
 *
 *   Turn it on/off with the ONLINE_BOOKING_PAUSED env var ("true"/"false")
 *   in Vercel + redeploy, or by changing DEFAULT_PAUSED below.
 */

const DEFAULT_PAUSED = false;

export const ONLINE_BOOKING_PAUSED =
  process.env.ONLINE_BOOKING_PAUSED != null ? process.env.ONLINE_BOOKING_PAUSED === "true" : DEFAULT_PAUSED;

export const BOOKING_PAUSED_MESSAGE =
  "Online booking is temporarily unavailable. Please call or WhatsApp 0903 460 0000 to book.";
