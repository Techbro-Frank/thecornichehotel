/**
 * @file Navbar — Scroll-adaptive navigation with mobile overlay
 * @description Fixed header that transitions from transparent (over the hero) to solid
 *   white with backdrop blur after scrolling. On the /rooms page, it starts in solid mode.
 *   Mobile menu opens a full-screen dark overlay with staggered Framer Motion link reveals.
 *   Also renders a fixed vertical "Contact Us" button on the right side of the viewport.
 */

"use client";

import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import Image from "next/image";
import { usePathname } from "next/navigation";
import { motion, AnimatePresence } from "framer-motion";
import { Menu, X, ShoppingBag, ArrowRight, CircleUserRound } from "lucide-react";
import { NAV_LINKS } from "@/lib/constants";
import { cn } from "@/lib/utils";
import { useCart } from "@/contexts/cart-context";

/** Pages that keep the nav permanently visible/sticky from mount. */
const ALWAYS_VISIBLE_PATHS = [
  "/rooms",
  "/about",
  "/ikoyi-apartments",
  "/contact",
  "/dining",
  "/special-offers",
  "/privacy",
  "/book",
  "/cart",
  "/checkout",
];

/** Adaptive navbar with scroll-based transparency and mobile menu overlay. */
export default function Navbar() {
  const pathname = usePathname();
  const [isVisible, setIsVisible] = useState(true);
  const [isScrolled, setIsScrolled] = useState(true);
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const { itemCount, lastAddedAt } = useCart();
  const [showGoToCart, setShowGoToCart] = useState(false);
  const cycleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const hasItems = itemCount > 0;

  const isActiveLink = (href: string) =>
    href === "/" ? pathname === "/" : pathname.startsWith(href);

  // Nudge the guest toward the cart for as long as there's something in it —
  // not a one-shot pop after adding, but a slow, repeating loop: slide out
  // from the icon, hold, retract, rest, repeat. `lastAddedAt` in the deps
  // restarts the cycle (visible right away) on a fresh add, but it keeps
  // looping on its own after that too, independent of further activity. No
  // point nudging toward the cart once the guest is already on it or past
  // it into checkout.
  const onCartOrCheckout = pathname.startsWith("/cart") || pathname.startsWith("/checkout");
  useEffect(() => {
    if (cycleTimerRef.current) clearTimeout(cycleTimerRef.current);
    if (!hasItems || onCartOrCheckout) {
      setShowGoToCart(false);
      return;
    }

    let cancelled = false;
    const VISIBLE_MS = 4500;
    const REST_MS = 5000;

    function showPhase() {
      if (cancelled) return;
      setShowGoToCart(true);
      cycleTimerRef.current = setTimeout(() => {
        if (cancelled) return;
        setShowGoToCart(false);
        cycleTimerRef.current = setTimeout(showPhase, REST_MS);
      }, VISIBLE_MS);
    }
    showPhase();

    return () => {
      cancelled = true;
      if (cycleTimerRef.current) clearTimeout(cycleTimerRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hasItems, onCartOrCheckout, lastAddedAt]);

  useEffect(() => {
    // Plain content pages keep the nav permanently visible/styled from mount
    const path = window.location.pathname;
    if (ALWAYS_VISIBLE_PATHS.some((p) => path.startsWith(p))) {
      setIsVisible(true);
      setIsScrolled(true);
      return;
    }

    const handleScroll = () => {
      const scrollY = window.scrollY;
      setIsVisible(scrollY > 150);
      setIsScrolled(scrollY > 200);
    };
    window.addEventListener("scroll", handleScroll, { passive: true });
    // Call handler once on mount
    handleScroll();
    return () => window.removeEventListener("scroll", handleScroll);
  }, []);

  // Lock body scroll when mobile menu is open
  useEffect(() => {
    if (isMobileMenuOpen) {
      document.body.style.overflow = "hidden";
    } else {
      document.body.style.overflow = "";
    }
    return () => {
      document.body.style.overflow = "";
    };
  }, [isMobileMenuOpen]);

  return (
    <>
      <header
        className={cn(
          "fixed top-0 left-0 right-0 z-50 transition-all duration-500",
          isVisible
            ? "opacity-100 translate-y-0 pointer-events-auto"
            : "opacity-0 -translate-y-4 pointer-events-none",
          isScrolled
            ? "bg-white/95 backdrop-blur-md shadow-soft py-3 border-b border-border-light text-dark"
            : "bg-transparent py-5"
        )}
        style={{
          transitionTimingFunction: "var(--ease-luxury)",
        }}
      >
        <div className="container-luxury flex items-center justify-between">
          {/* Logo */}
          <Link href="/" className="relative z-10 block">
            <Image
              src="/images/Corniche-Logo.png"
              alt="The Corniche Hotel"
              width={180}
              height={50}
              className="h-10 md:h-12 w-auto object-contain"
              priority
            />
          </Link>

          {/* Desktop Navigation + CTA, grouped together on the right */}
          <div className="flex items-center gap-8">
            <nav className="hidden lg:flex items-center gap-5 xl:gap-6">
              {NAV_LINKS.map((link) => {
                const isActive = isActiveLink(link.href);
                return (
                  <Link
                    key={link.href}
                    href={link.href}
                    className={cn(
                      "relative text-[13px] font-medium tracking-[0.1em] uppercase transition-colors group",
                      isScrolled
                        ? isActive
                          ? "text-gold"
                          : "text-dark hover:text-gold"
                        : isActive
                          ? "text-white"
                          : "text-white/90 hover:text-white"
                    )}
                    style={{ transitionDuration: "var(--duration-fast)" }}
                  >
                    {link.label}
                    <span
                      className={cn(
                        "absolute -bottom-1 left-0 h-[1px] transition-all",
                        isActive ? "w-full" : "w-0 group-hover:w-full",
                        isScrolled ? "bg-gold" : "bg-white"
                      )}
                      style={{
                        transitionDuration: "var(--duration-normal)",
                        transitionTimingFunction: "var(--ease-luxury)",
                      }}
                    />
                  </Link>
                );
              })}
            </nav>

            {/* Cart + Book Now CTA + Mobile Toggle */}
            <div className="flex items-center gap-4">
              <Link
                href="/cart"
                className={cn("relative p-1.5 transition-colors", isScrolled ? "text-dark" : "text-white")}
                aria-label={`Cart${itemCount > 0 ? ` (${itemCount} item${itemCount === 1 ? "" : "s"})` : ""}`}
              >
                <ShoppingBag size={20} />
                {itemCount > 0 && (
                  <span className="absolute -top-1 -right-1 flex h-4 min-w-4 items-center justify-center rounded-full bg-gold px-1 text-[10px] font-semibold text-dark">
                    {itemCount}
                    {showGoToCart && (
                      <span className="absolute inset-0 rounded-full bg-gold animate-ping" />
                    )}
                  </span>
                )}

                <AnimatePresence>
                  {showGoToCart && (
                    <motion.span
                      initial={{ opacity: 0, scale: 0.2, x: 14, y: -10 }}
                      animate={{ opacity: 1, scale: 1, x: 0, y: 0 }}
                      exit={{ opacity: 0, scale: 0.2, x: 14, y: -10 }}
                      transition={{ duration: 0.5, ease: [0.34, 1.56, 0.64, 1] }}
                      style={{ transformOrigin: "top right" }}
                      className="pointer-events-none absolute top-full right-0 mt-2 z-50 whitespace-nowrap rounded-full bg-gold px-3 py-1.5 text-[11px] font-semibold uppercase tracking-wider text-dark shadow-lg flex items-center gap-1.5"
                    >
                      <motion.span
                        animate={{ x: [0, 3, 0] }}
                        transition={{ duration: 1, repeat: Infinity, ease: "easeInOut" }}
                        className="flex items-center gap-1.5"
                      >
                        Go to Cart
                        <ArrowRight size={12} />
                      </motion.span>
                      <span className="absolute -top-1 right-4 w-2 h-2 bg-gold rotate-45" />
                    </motion.span>
                  )}
                </AnimatePresence>
              </Link>

              <Link
                href="/book"
                className={cn(
                  "hidden sm:inline-flex items-center px-6 py-2.5 text-[12px] font-medium tracking-[0.15em] uppercase transition-all",
                  isScrolled
                    ? "bg-gold text-dark hover:bg-bronze"
                    : "bg-white/15 text-white border border-white/30 hover:bg-white/25"
                )}
                style={{
                  transitionDuration: "var(--duration-normal)",
                  transitionTimingFunction: "var(--ease-luxury)",
                }}
              >
                Book Now
              </Link>

              <Link
                href="/admin/login"
                className={cn(
                  "p-1.5 transition-colors",
                  isScrolled ? "text-dark hover:text-gold" : "text-white hover:text-white/80"
                )}
                aria-label="Staff Login"
                title="Staff Login"
              >
                <CircleUserRound size={20} />
              </Link>

              {/* Mobile Menu Toggle — only opens; the overlay owns its own
                  close button so the two never fight over z-index. Disabled
                  while open since it sits underneath the overlay anyway. */}
              <button
                onClick={() => setIsMobileMenuOpen(true)}
                disabled={isMobileMenuOpen}
                tabIndex={isMobileMenuOpen ? -1 : 0}
                aria-hidden={isMobileMenuOpen}
                className={cn(
                  "lg:hidden relative z-[60] p-2 transition-colors",
                  isMobileMenuOpen ? "text-white" : isScrolled ? "text-dark" : "text-white"
                )}
                aria-label="Open menu"
              >
                <Menu size={24} />
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Mobile Menu Overlay */}
      <AnimatePresence>
        {isMobileMenuOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.4 }}
            className="fixed inset-0 z-[55] bg-dark"
          >
            {/* Close button — rendered inside the overlay itself (not the
                header) so it's never at the mercy of header/overlay z-index
                ordering, which otherwise collides with other fixed-position
                overlays (e.g. the testimonials review modal) elsewhere on
                the site. */}
            <button
              onClick={() => setIsMobileMenuOpen(false)}
              className="absolute right-4 top-4 sm:right-6 sm:top-6 z-10 p-2 text-white"
              aria-label="Close menu"
            >
              <X size={24} />
            </button>

            <div className="flex flex-col items-center justify-center h-full gap-8">
              {NAV_LINKS.map((link, index) => (
                <motion.div
                  key={link.href}
                  initial={{ opacity: 0, y: 30 }}
                  animate={{ opacity: 1, y: 0 }}
                  exit={{ opacity: 0, y: -20 }}
                  transition={{
                    delay: index * 0.08,
                    duration: 0.5,
                    ease: [0.25, 0.46, 0.45, 0.94],
                  }}
                >
                  <Link
                    href={link.href}
                    onClick={() => setIsMobileMenuOpen(false)}
                    className={cn(
                      "font-[family-name:var(--font-heading)] text-2xl md:text-3xl tracking-[0.08em] uppercase transition-colors",
                      isActiveLink(link.href) ? "text-gold" : "text-white/90 hover:text-gold"
                    )}
                    style={{ transitionDuration: "var(--duration-fast)" }}
                  >
                    {link.label}
                  </Link>
                </motion.div>
              ))}

              <motion.div
                initial={{ opacity: 0, y: 30 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                transition={{
                  delay: NAV_LINKS.length * 0.08,
                  duration: 0.5,
                }}
                className="mt-4"
              >
                <Link href="/book" onClick={() => setIsMobileMenuOpen(false)} className="btn-primary">
                  <span>Book Your Stay</span>
                </Link>
              </motion.div>

              {/* Decorative Line */}
              <motion.div
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ delay: 0.6, duration: 0.8 }}
                className="divider-gold-wide mt-6"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Fixed 'Contact Us' Right Side Button */}
      <div className="fixed right-0 top-1/2 -translate-y-1/2 z-40 hidden md:block">
        <Link
          href="/contact"
          className="block bg-black text-[#F5F1EB] hover:bg-[#CFA785] hover:text-black border-l border-t border-b border-gold/30 px-2.5 py-4 uppercase tracking-[0.2em] text-[10px] font-semibold transition-all duration-300 shadow-lg [writing-mode:vertical-lr]"
          style={{
            letterSpacing: "0.2em",
            boxShadow: "-6px 6px 24px rgba(0, 0, 0, 0.2)"
          }}
        >
          Contact Us
        </Link>
      </div>
    </>
  );
}
