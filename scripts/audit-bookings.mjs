#!/usr/bin/env node
/**
 * Booking audit — website orders vs Anli, for double-booking investigations.
 *
 * For every website order created since --since, prints:
 *   - the guest, room type, stay dates, payment/Anli status and Anli booking code
 *   - whether that booking actually exists in Anli
 *   - every other Anli booking for the same room type that overlaps those dates,
 *     with when it was created and by which channel
 *   - per night: how many of that room type's rooms were already taken in Anli
 *     at the moment the guest started checkout, vs how many rooms exist
 *   - a verdict: was the room free in Anli when the website sold it?
 * Also lists every Anli webhook event received in the window.
 *
 * Read-only: it never writes to the database or to Anli.
 *
 * Run (needs the production env vars):
 *   npx vercel env pull .env.audit --environment=production
 *   node --env-file=.env.audit scripts/audit-bookings.mjs --since "2026-12-08T12:00:00+01:00"
 * Writes the report to booking-audit-<timestamp>.md and prints it.
 */

import fs from "node:fs";
import { createClient } from "@libsql/client";

const HOTEL_ID = 8;
const CM_BASE = process.env.CHANNEL_MANAGER_BASE_URL ?? "https://channel-manager-8rq4.onrender.com/api/v1";
const CM_KEY = process.env.CHANNEL_MANAGER_API_KEY;

const args = process.argv.slice(2);
const sinceArg = args[args.indexOf("--since") + 1];
const since = args.includes("--since") && sinceArg ? new Date(sinceArg) : new Date(Date.now() - 24 * 3600 * 1000);
if (Number.isNaN(since.getTime())) throw new Error(`Bad --since value: ${sinceArg}`);

if (!process.env.TURSO_DATABASE_URL) throw new Error("TURSO_DATABASE_URL missing — run with the production env file.");
if (!CM_KEY) throw new Error("CHANNEL_MANAGER_API_KEY missing — run with the production env file.");
if (process.env.CHANNEL_MANAGER_MOCK === "true") console.warn("WARNING: CHANNEL_MANAGER_MOCK=true in this env file.");

const db = createClient({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN });

async function cm(path) {
  const res = await fetch(`${CM_BASE}${path}`, { headers: { "x-api-key": CM_KEY } });
  const text = await res.text();
  if (!res.ok) throw new Error(`Channel Manager ${path} -> ${res.status}: ${text.slice(0, 300)}`);
  return text ? JSON.parse(text) : null;
}

/** SQLite CURRENT_TIMESTAMP is UTC "YYYY-MM-DD HH:MM:SS" without a zone. */
const sqlUtc = (s) => new Date(s.includes("T") ? s : `${s.replace(" ", "T")}Z`);
const lagos = (d) =>
  d.toLocaleString("en-GB", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" }) + " (Lagos)";
const day = (s) => String(s).slice(0, 10);
const isCancelled = (b) => /cancel/i.test(String(b.bookingStatus ?? b.status ?? ""));

function nights(checkIn, checkOut) {
  const out = [];
  for (let d = new Date(`${checkIn}T00:00:00Z`); d < new Date(`${checkOut}T00:00:00Z`); d = new Date(d.getTime() + 86400000)) {
    out.push(d.toISOString().slice(0, 10));
  }
  return out;
}
const covers = (b, night) => day(b.startDate) <= night && night < day(b.endDate);

async function main() {
  const lines = [];
  const log = (s = "") => lines.push(s);

  log(`# Booking audit`);
  log(`Window: ${lagos(since)} → ${lagos(new Date())}`);
  log();

  // ── Anli reference data ──
  const roomTypes = await cm(`/channel-manager/hotels/${HOTEL_ID}/roomtypes`);
  const capacity = new Map(roomTypes.roomTypes.map((rt) => [rt.id, { name: rt.name, rooms: rt.rooms ?? [] }]));

  const anliBookings = [];
  for (let offset = 0; ; offset += 100) {
    const page = await cm(`/channel-manager/bookings?hotelId=${HOTEL_ID}&limit=100&offset=${offset}`);
    anliBookings.push(...(page.bookings ?? []));
    if (!page.bookings?.length || anliBookings.length >= (page.total ?? 0)) break;
  }
  log(`Anli bookings loaded: ${anliBookings.length}`);
  log();

  // ── Website orders in the window ──
  const orders = (await db.execute("SELECT * FROM orders ORDER BY created_at")).rows.filter((o) => sqlUtc(o.created_at) >= since);
  log(`## Website orders since ${lagos(since)}: ${orders.length}`);
  log();

  for (const o of orders) {
    const created = sqlUtc(o.created_at);
    const items = (await db.execute({ sql: "SELECT * FROM order_items WHERE order_id = ?", args: [o.id] })).rows;
    log(`### Order ${o.id}`);
    log(`- Guest: ${o.guest_name} · ${o.guest_email} · ${o.guest_phone}`);
    log(`- Checkout started: ${lagos(created)} · last updated: ${lagos(sqlUtc(o.updated_at))}`);
    log(`- Status: **${o.status}** · ₦${Number(o.amount_naira).toLocaleString()}`);

    for (const it of items) {
      const rtId = Number(it.anli_room_type_id);
      const cap = capacity.get(rtId);
      const totalRooms = cap?.rooms.length ?? "?";
      log();
      log(`#### ${it.room_name} (Anli type ${rtId}) · ${it.check_in} → ${it.check_out} · ${it.rooms_count} room(s) · item status **${it.status}** · Anli code: ${it.anli_booking_code ?? "NONE"}`);

      const own = anliBookings.find(
        (b) => (it.anli_booking_code && b.bookingCode === it.anli_booking_code) || String(b.otaBookingCode ?? "") === `${o.id}-${it.id}`
      );
      log(`- In Anli? ${own ? `YES — ${own.bookingCode}, created ${lagos(new Date(own.createdAt))}, room ${own.roomNumber ?? "not assigned"}, status ${own.bookingStatus ?? own.status ?? "?"}` : "**NO — this website booking is not in Anli**"}`);

      const overlapping = anliBookings.filter(
        (b) => Number(b.roomtypeId ?? b.roomTypeId) === rtId && b !== own && day(b.startDate) < it.check_out && it.check_in < day(b.endDate)
      );
      log(`- Room type has ${totalRooms} room(s) in Anli. Other Anli bookings overlapping these dates: ${overlapping.length}`);
      for (const b of overlapping.sort((a, c) => new Date(a.createdAt) - new Date(c.createdAt))) {
        const when = new Date(b.createdAt);
        log(
          `  - ${b.bookingCode} · ${b.fullName} · ${day(b.startDate)} → ${day(b.endDate)} · room ${b.roomNumber ?? "unassigned"} · ` +
            `status ${b.bookingStatus ?? "?"} · source ${b.source ?? (b.otaBookingCode ? "OTA/website" : "front desk?")} · ` +
            `created ${lagos(when)} — ${when < created ? "BEFORE" : "AFTER"} the website checkout`
        );
      }

      log(`- Per night, rooms already taken in Anli when checkout started (excl. cancelled):`);
      let fullAtSale = false;
      for (const n of nights(it.check_in, it.check_out)) {
        const takenBefore = overlapping.filter((b) => !isCancelled(b) && covers(b, n) && new Date(b.createdAt) < created).length;
        const takenNow = overlapping.filter((b) => !isCancelled(b) && covers(b, n)).length;
        if (typeof totalRooms === "number" && takenBefore + Number(it.rooms_count) > totalRooms) fullAtSale = true;
        log(`  - ${n}: ${takenBefore} taken at sale time, ${takenNow} taken now (+${it.rooms_count} website) of ${totalRooms}`);
      }

      try {
        const live = await cm(
          `/channel-manager/availability/live?hotelId=${HOTEL_ID}&roomtypeId=${rtId}&checkInDate=${it.check_in}&checkOutDate=${it.check_out}`
        );
        const m = live.roomTypes?.find((r) => r.roomTypeId === rtId) ?? live.roomTypes?.[0];
        log(`- Anli live availability right now: ${m ? `${m.roomsAvailable} available (available=${m.available})` : "no data"}`);
      } catch (e) {
        log(`- Anli live availability right now: error (${e.message})`);
      }

      log(
        `- **Verdict:** ${
          fullAtSale
            ? "Anli ALREADY had this room type full when the website sold it → the website's availability check was wrong (or Anli's live-availability count ignores some bookings)."
            : "Anli still had a free room when the website sold it → the clash came from a booking entered into Anli AFTER the website sale (or never entered), or from room assignment at the front desk."
        }`
      );
    }
    log();
  }

  // ── Anli webhook events received ──
  const events = (await db.execute("SELECT id, source, event_type, signature_valid, created_at, raw_payload FROM webhook_events ORDER BY created_at")).rows.filter(
    (e) => sqlUtc(e.created_at) >= since
  );
  log(`## Webhook events received since ${lagos(since)}: ${events.length}`);
  for (const e of events) {
    let code = "";
    try {
      code = JSON.parse(e.raw_payload)?.data?.bookingCode ?? "";
    } catch {}
    log(`- ${lagos(sqlUtc(e.created_at))} · ${e.source} · ${e.event_type} ${code} · signature ${e.signature_valid ? "ok" : "INVALID"}`);
  }

  const report = lines.join("\n");
  const file = `booking-audit-${new Date().toISOString().replace(/[:.]/g, "-")}.md`;
  fs.writeFileSync(file, report);
  console.log(report);
  console.log(`\nSaved to ${file}`);
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
