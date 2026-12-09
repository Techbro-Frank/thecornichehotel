"use client";

/**
 * @file BookingsClient — full booking history / audit log
 * @description One row per room line item (an order can have several), with
 *   every detail needed for an audit: guest contact, dates, amounts, Anli
 *   sync status, timestamps. Printable via the browser's own print dialog —
 *   nav/filters are hidden in print via Tailwind's print: variants rather
 *   than a separate print view. Table uses auto layout (no forced w-full) so
 *   columns size to their own content instead of stretching evenly.
 */

import { useEffect, useMemo, useState } from "react";
import { Loader2, Printer, Search } from "lucide-react";

interface OrderItemRow {
  id: number;
  room_slug: string;
  room_name: string;
  check_in: string;
  check_out: string;
  adults: number;
  children: number;
  rooms_count: number;
  nightly_rate: number;
  line_total_naira: number;
  status: string;
  anli_booking_code: string | null;
}

interface OrderRow {
  id: string;
  amount_naira: number;
  guest_title: string | null;
  guest_name: string;
  guest_email: string;
  guest_phone: string;
  guest_country: string | null;
  status: string;
  created_at: string;
  updated_at: string;
  items: OrderItemRow[];
}

const STATUS_STYLES: Record<string, string> = {
  confirmed: "bg-emerald-100 text-emerald-800",
  paid: "bg-blue-100 text-blue-800",
  pending: "bg-amber-100 text-amber-800",
  partially_confirmed: "bg-orange-100 text-orange-800",
  failed: "bg-red-100 text-red-800",
  cancelled: "bg-gray-100 text-gray-600",
  anli_sync_failed: "bg-red-100 text-red-800",
};

const PAGE_SIZE_OPTIONS = [10, 20, 50, 100];

/** created_at is SQLite's CURRENT_TIMESTAMP — UTC, "YYYY-MM-DD HH:MM:SS", no zone marker. */
function formatCreatedAt(sqlUtc: string): string {
  const date = new Date(sqlUtc.replace(" ", "T") + "Z");
  return date.toLocaleString("en-GB", {
    timeZone: "Africa/Lagos",
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function BookingsClient() {
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [pageSize, setPageSize] = useState(10);
  const [page, setPage] = useState(1);

  useEffect(() => {
    fetch("/api/admin/bookings")
      .then((res) => {
        if (!res.ok) throw new Error();
        return res.json();
      })
      .then((data) => setOrders(data.orders))
      .catch(() => setError("Could not load bookings."));
  }, []);

  const allRows = useMemo(() => {
    if (!orders) return [];
    const flattened = orders.flatMap((order) => order.items.map((item) => ({ order, item })));
    return flattened.filter(({ order }) => {
      if (statusFilter !== "all" && order.status !== statusFilter) return false;
      const createdDate = order.created_at.slice(0, 10);
      if (fromDate && createdDate < fromDate) return false;
      if (toDate && createdDate > toDate) return false;
      if (!search.trim()) return true;
      const q = search.trim().toLowerCase();
      return (
        order.guest_name.toLowerCase().includes(q) ||
        order.guest_email.toLowerCase().includes(q) ||
        order.guest_phone.includes(q) ||
        order.id.toLowerCase().includes(q)
      );
    });
  }, [orders, search, statusFilter, fromDate, toDate]);

  // Reset to page 1 whenever a filter changes — adjusted during render (React's
  // own recommended pattern for this) rather than in an effect, which would
  // cost an extra render/commit cycle for something this cheap.
  const filterSignature = `${search}|${statusFilter}|${fromDate}|${toDate}|${pageSize}`;
  const [lastFilterSignature, setLastFilterSignature] = useState(filterSignature);
  if (filterSignature !== lastFilterSignature) {
    setLastFilterSignature(filterSignature);
    setPage(1);
  }

  const totalPages = Math.max(1, Math.ceil(allRows.length / pageSize));
  const currentPage = Math.min(page, totalPages);
  const pageRows = allRows.slice((currentPage - 1) * pageSize, currentPage * pageSize);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-4 mb-6 print:hidden">
        <div>
          <h1 className="font-[family-name:var(--font-heading)] text-2xl text-dark tracking-[0.05em] uppercase font-light">
            Bookings
          </h1>
          <p className="text-sm text-muted mt-1">Every booking made through the website — full audit detail.</p>
        </div>
        <button
          type="button"
          onClick={() => window.print()}
          className="flex items-center gap-2 px-4 py-2 border border-border text-xs font-medium uppercase tracking-wider text-dark hover:border-gold hover:text-gold transition-colors"
        >
          <Printer size={14} />
          Print / Export
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3 mb-5 print:hidden">
        <div className="relative flex-1 min-w-[220px]">
          <label className="label-uppercase text-[11px] block mb-2">Search</label>
          <Search size={15} className="absolute left-3 top-[42px] -translate-y-1/2 text-muted" />
          <input
            type="text"
            placeholder="Guest name, email, phone, or order ID…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full pl-9 pr-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
          />
        </div>
        <div>
          <label className="label-uppercase text-[11px] block mb-2">Status</label>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
          >
            <option value="all">All Statuses</option>
            <option value="confirmed">Confirmed</option>
            <option value="partially_confirmed">Partially Confirmed</option>
            <option value="paid">Paid</option>
            <option value="pending">Pending</option>
            <option value="failed">Failed</option>
            <option value="cancelled">Cancelled</option>
          </select>
        </div>
        <div>
          <label className="label-uppercase text-[11px] block mb-2">From</label>
          <input
            type="date"
            value={fromDate}
            onChange={(e) => setFromDate(e.target.value)}
            className="px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
          />
        </div>
        <div>
          <label className="label-uppercase text-[11px] block mb-2">To</label>
          <input
            type="date"
            value={toDate}
            onChange={(e) => setToDate(e.target.value)}
            className="px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
          />
        </div>
        <div>
          <label className="label-uppercase text-[11px] block mb-2">Show</label>
          <select
            value={pageSize}
            onChange={(e) => setPageSize(Number(e.target.value))}
            className="px-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
          >
            {PAGE_SIZE_OPTIONS.map((n) => (
              <option key={n} value={n}>{n} per page</option>
            ))}
          </select>
        </div>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      {!orders && !error && (
        <div className="flex items-center justify-center py-16">
          <Loader2 size={24} className="text-gold animate-spin" />
        </div>
      )}

      {orders && (
        <>
          <p className="text-xs text-muted mb-3 print:block hidden">
            Printed {new Date().toLocaleString("en-GB", { timeZone: "Africa/Lagos" })}
            {fromDate || toDate ? ` — ${fromDate || "start"} to ${toDate || "now"}` : ""} — {allRows.length} line item(s)
          </p>
          <div className="bg-white border border-border overflow-x-auto">
            <table className="text-sm print:w-full">
              <thead>
                <tr className="border-b border-border text-left text-[11px] uppercase tracking-wider text-muted">
                  <th className="px-3 py-3 whitespace-nowrap">S/N</th>
                  <th className="px-4 py-3 whitespace-nowrap">Order</th>
                  <th className="px-4 py-3 whitespace-nowrap">Guest</th>
                  <th className="px-2 py-3 whitespace-nowrap">Contact</th>
                  <th className="px-4 py-3 whitespace-nowrap">Room</th>
                  <th className="px-4 py-3 whitespace-nowrap">Stay Dates</th>
                  <th className="px-4 py-3 whitespace-nowrap">Rooms / Guests</th>
                  <th className="px-4 py-3 whitespace-nowrap">Line Total</th>
                  <th className="px-4 py-3 whitespace-nowrap">Order Status</th>
                  <th className="px-4 py-3 whitespace-nowrap">Anli Code</th>
                  <th className="px-4 py-3 whitespace-nowrap">Booked On</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map(({ order, item }, i) => (
                  <tr key={item.id} className="border-b border-border last:border-0 align-top">
                    <td className="px-3 py-3 whitespace-nowrap text-muted">
                      {(currentPage - 1) * pageSize + i + 1}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-muted">
                      {order.id.replace("CORNICHE-", "").slice(0, 8)}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {order.guest_title ? `${order.guest_title} ` : ""}
                      {order.guest_name}
                    </td>
                    <td className="px-2 py-3 whitespace-nowrap text-xs text-muted">
                      <div>{order.guest_email}</div>
                      <div>{order.guest_phone}</div>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">{item.room_name}</td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {item.check_in} → {item.check_out}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      {item.rooms_count} room{item.rooms_count === 1 ? "" : "s"} · {item.adults} adult{item.adults === 1 ? "" : "s"}
                      {item.children > 0 ? `, ${item.children} child${item.children === 1 ? "" : "ren"}` : ""}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-medium">
                      ₦{item.line_total_naira.toLocaleString()}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap">
                      <span className={`px-2 py-1 rounded-full text-[11px] font-medium ${STATUS_STYLES[order.status] ?? "bg-gray-100 text-gray-600"}`}>
                        {order.status.replace(/_/g, " ")}
                      </span>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap font-mono text-xs text-muted">
                      {item.anli_booking_code ?? "—"}
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-xs text-muted">{formatCreatedAt(order.created_at)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            {allRows.length === 0 && <p className="text-sm text-muted text-center py-10">No bookings match.</p>}
          </div>

          {allRows.length > 0 && (
            <div className="flex items-center justify-between mt-4 text-xs text-muted print:hidden">
              <span>
                Showing {(currentPage - 1) * pageSize + 1}–{Math.min(currentPage * pageSize, allRows.length)} of {allRows.length}
              </span>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                  disabled={currentPage === 1}
                  className="px-3 py-1.5 border border-border disabled:opacity-40 hover:border-gold hover:text-gold transition-colors"
                >
                  Previous
                </button>
                <span>Page {currentPage} of {totalPages}</span>
                <button
                  type="button"
                  onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                  disabled={currentPage === totalPages}
                  className="px-3 py-1.5 border border-border disabled:opacity-40 hover:border-gold hover:text-gold transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
