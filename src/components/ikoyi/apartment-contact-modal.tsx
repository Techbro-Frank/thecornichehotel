/**
 * @file ApartmentContactModal — Ikoyi Apartments Paystack booking modal
 * @description Clicking "Book Now" on any Ikoyi Apartment opens this modal
 *   where the guest picks their dates and enters their details, then proceeds
 *   directly to Paystack to complete payment.
 */

"use client";

import { useState } from "react";
import { motion, AnimatePresence } from "framer-motion";
import { X, Lock } from "lucide-react";
import { todayISO, addDaysISO } from "@/lib/utils";

const TITLES = ["Mr", "Mrs", "Ms", "Dr", "Chief"] as const;
const COUNTRIES = ["Nigeria", "Ghana", "United Kingdom", "United States", "Canada", "South Africa", "Other"];
const NIGHTLY_RATE = 300000;

interface ApartmentContactModalProps {
  isOpen: boolean;
  onClose: () => void;
  apartmentName: string;
}

export default function ApartmentContactModal({
  isOpen,
  onClose,
  apartmentName,
}: ApartmentContactModalProps) {
  const [checkIn, setCheckIn] = useState(() => todayISO());
  const [checkOut, setCheckOut] = useState(() => todayISO(1));
  const [title, setTitle] = useState<string>("Mr");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [country, setCountry] = useState("Nigeria");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const nights = Math.max(
    1,
    Math.round((new Date(`${checkOut}T00:00:00Z`).getTime() - new Date(`${checkIn}T00:00:00Z`).getTime()) / 86400000)
  );
  const totalNaira = NIGHTLY_RATE * nights;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch("/api/ikoyi/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          apartmentName,
          checkIn,
          checkOut,
          guest: { title, fullName, email, phone, country },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Could not start payment — please try again.");
        return;
      }
      window.location.href = data.authorizationUrl;
    } catch {
      setError("Could not reach checkout — please check your connection and try again.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AnimatePresence>
      {isOpen && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center p-4 sm:p-6 overflow-y-auto">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 bg-black/70 backdrop-blur-sm"
          />
          <motion.div
            initial={{ opacity: 0, scale: 0.95, y: 20 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.95, y: 20 }}
            transition={{ type: "spring", duration: 0.5 }}
            className="relative bg-white max-w-md w-full p-6 sm:p-8 shadow-2xl z-10 my-auto"
          >
            <button
              type="button"
              onClick={onClose}
              className="absolute right-4 top-4 w-8 h-8 flex items-center justify-center border border-border text-muted hover:text-dark hover:border-dark transition-colors"
              aria-label="Close"
            >
              <X size={15} />
            </button>

            <p className="label-uppercase mb-1">Ikoyi Apartments</p>
            <h3 className="heading-3 text-dark mb-1">{apartmentName}</h3>
            <p className="text-xs text-muted mb-5">
              ₦{NIGHTLY_RATE.toLocaleString()} / Night · {nights} night{nights === 1 ? "" : "s"} ={" "}
              <span className="text-dark font-medium">₦{totalNaira.toLocaleString()}</span>
            </p>

            <form onSubmit={handleSubmit} className="space-y-3.5 text-left">
              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="label-uppercase text-[10px]" htmlFor="ikoyi-checkin">Check-in</label>
                  <input
                    id="ikoyi-checkin"
                    type="date"
                    required
                    min={todayISO()}
                    value={checkIn}
                    onChange={(e) => {
                      const next = e.target.value;
                      setCheckIn(next);
                      if (checkOut <= next) setCheckOut(addDaysISO(next, 1));
                    }}
                    className="w-full px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-uppercase text-[10px]" htmlFor="ikoyi-checkout">Check-out</label>
                  <input
                    id="ikoyi-checkout"
                    type="date"
                    required
                    min={addDaysISO(checkIn, 1)}
                    value={checkOut}
                    onChange={(e) => setCheckOut(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="label-uppercase text-[10px]" htmlFor="ikoyi-title">Title</label>
                  <select
                    id="ikoyi-title"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                  >
                    {TITLES.map((t) => (
                      <option key={t} value={t}>{t}</option>
                    ))}
                  </select>
                </div>
                <div className="flex flex-col gap-1 col-span-2">
                  <label className="label-uppercase text-[10px]" htmlFor="ikoyi-name">Full Name</label>
                  <input
                    id="ikoyi-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                  />
                </div>
              </div>

              <div className="flex flex-col gap-1">
                <label className="label-uppercase text-[10px]" htmlFor="ikoyi-email">Email</label>
                <input
                  id="ikoyi-email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="flex flex-col gap-1">
                  <label className="label-uppercase text-[10px]" htmlFor="ikoyi-phone">Phone</label>
                  <input
                    id="ikoyi-phone"
                    type="tel"
                    required
                    minLength={7}
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className="w-full px-3 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <label className="label-uppercase text-[10px]" htmlFor="ikoyi-country">Country</label>
                  <select
                    id="ikoyi-country"
                    value={country}
                    onChange={(e) => setCountry(e.target.value)}
                    className="w-full px-2.5 py-2 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
                  >
                    {COUNTRIES.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
              </div>

              {error && <p className="text-xs text-red-600">{error}</p>}

              <button
                type="submit"
                disabled={submitting}
                className="btn-primary w-full !py-3 mt-2 disabled:opacity-60"
              >
                <span className="flex items-center justify-center gap-2">
                  <Lock size={14} />
                  {submitting ? "Redirecting to Paystack…" : `Pay ₦${totalNaira.toLocaleString()}`}
                </span>
              </button>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
}
