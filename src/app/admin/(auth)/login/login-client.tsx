"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Lock, Mail, KeyRound, ArrowLeft } from "lucide-react";

export default function LoginClient() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/admin/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, password }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => null);
        setError(data?.error ?? "Could not log in — please try again.");
        return;
      }
      router.push("/admin/bookings");
      router.refresh();
    } catch {
      setError("Could not reach the server — please check your connection.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-beige flex items-center justify-center p-6">
      <div className="w-full max-w-sm">
        <div className="flex flex-col items-center mb-8">
          <div className="w-12 h-12 rounded-full bg-dark flex items-center justify-center mb-4">
            <Lock size={18} className="text-gold" />
          </div>
          <h1 className="font-[family-name:var(--font-heading)] text-xl text-dark tracking-[0.05em] uppercase font-light">
            Corniche Admin
          </h1>
          <p className="text-xs text-muted mt-1">Management access only</p>
        </div>

        <form onSubmit={handleSubmit} className="bg-white border border-border p-6 space-y-4">
          <div className="flex flex-col gap-2">
            <label className="label-uppercase text-[11px]" htmlFor="admin-email">Email</label>
            <div className="relative">
              <Mail size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="admin-email"
                type="email"
                required
                autoComplete="username"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              />
            </div>
          </div>

          <div className="flex flex-col gap-2">
            <label className="label-uppercase text-[11px]" htmlFor="admin-password">Password</label>
            <div className="relative">
              <KeyRound size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
              <input
                id="admin-password"
                type="password"
                required
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full pl-9 pr-3 py-2.5 bg-white border border-border text-sm text-dark focus:outline-none focus:border-gold"
              />
            </div>
          </div>

          {error && <p className="text-xs text-red-600">{error}</p>}

          <button type="submit" disabled={loading} className="btn-primary w-full !py-3 disabled:opacity-60">
            <span>{loading ? "Logging in…" : "Log In"}</span>
          </button>
        </form>

        <div className="mt-6 text-center">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs uppercase tracking-wider text-muted hover:text-gold transition-colors"
          >
            <ArrowLeft size={13} />
            Back to Website
          </Link>
        </div>
      </div>
    </main>
  );
}
