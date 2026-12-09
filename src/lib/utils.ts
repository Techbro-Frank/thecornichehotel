/**
 * @file Utility Functions
 * @description Shared helper functions used across the application.
 */

import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Merges Tailwind CSS class names with conflict resolution.
 * Combines clsx (conditional classes) with tailwind-merge (deduplication).
 */
export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** Today (or N days from today) in Lagos time as YYYY-MM-DD, for date input `min`/default values. */
export function todayISO(offsetDays = 0): string {
  const lagosToday = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(new Date());
  return offsetDays === 0 ? lagosToday : addDaysISO(lagosToday, offsetDays);
}

/** A YYYY-MM-DD date string, N days later, also as YYYY-MM-DD (timezone-safe UTC math). */
export function addDaysISO(dateISO: string, days: number): string {
  const d = new Date(`${dateISO}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().split("T")[0];
}
