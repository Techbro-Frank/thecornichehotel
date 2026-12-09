"use client";

/**
 * @file AdminShell — shared nav/header for every page under /admin/(protected)
 * @description One consistent structure (logo, nav tabs, logged-in email,
 *   logout) instead of each admin page rolling its own header, like before.
 */

import { useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Bell, CalendarDays, ClipboardList, LayoutGrid, LogOut, Lock } from "lucide-react";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/admin/bookings", label: "Bookings", icon: ClipboardList },
  { href: "/admin/block-rooms", label: "Block Rooms", icon: Lock },
  { href: "/admin/availability", label: "Availability", icon: CalendarDays },
  { href: "/admin/notifications", label: "Notifications", icon: Bell },
];

export default function AdminShell({ email, children }: { email: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [loggingOut, setLoggingOut] = useState(false);

  async function handleLogout() {
    setLoggingOut(true);
    await fetch("/api/admin/logout", { method: "POST" });
    router.push("/admin/login");
    router.refresh();
  }

  return (
    <div className="min-h-screen bg-beige">
      <header className="bg-white border-b border-border">
        <div className="container-luxury flex items-center justify-between py-4">
          <div className="flex items-center gap-2.5">
            <LayoutGrid size={20} className="text-gold" />
            <span className="font-[family-name:var(--font-heading)] text-lg text-dark tracking-[0.05em] uppercase font-light">
              Corniche Admin
            </span>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-xs text-muted hidden sm:inline">{email}</span>
            <button
              type="button"
              onClick={handleLogout}
              disabled={loggingOut}
              className="flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-muted hover:text-red-600 transition-colors disabled:opacity-50"
            >
              <LogOut size={14} />
              {loggingOut ? "Logging out…" : "Log Out"}
            </button>
          </div>
        </div>
        <nav className="container-luxury flex items-center gap-1 overflow-x-auto">
          {NAV_ITEMS.map((item) => {
            const active = pathname?.startsWith(item.href);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "flex items-center gap-1.5 px-4 py-3 text-xs font-medium uppercase tracking-wider border-b-2 whitespace-nowrap transition-colors",
                  active ? "border-gold text-gold" : "border-transparent text-muted hover:text-dark"
                )}
              >
                <Icon size={14} />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </header>

      <main className="container-luxury py-8">{children}</main>
    </div>
  );
}
