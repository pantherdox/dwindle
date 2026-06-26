"use client";
import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import type { Role } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/types";

function SignupForm() {
  const router = useRouter();
  const params = useSearchParams();
  const role = (params.get("role") as Role) || "founder";

  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Phase 7.1 — country routes the user to Stripe (default) or Razorpay (IN).
  // Cannot be changed after signup without admin help; this is intentional —
  // the provider-side customer ID is country-scoped.
  const [country, setCountry] = useState("US");
  const [referral, setReferral] = useState(params.get("ref") ?? "");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    const res = await fetch("/api/register", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        name,
        email,
        password,
        role,
        country,
        referralCode: referral.trim().toUpperCase() || undefined,
      }),
    });
    setLoading(false);
    if (!res.ok) {
      const j = await res.json().catch(() => ({}));
      setErr(j.error || "Could not create account");
      return;
    }
    router.push(`/login?email=${encodeURIComponent(email)}`);
  }

  return (
    <form
      onSubmit={onSubmit}
      className="w-full max-w-md rounded-2xl border border-border bg-surface p-8"
    >
      <div className="flex items-center justify-between mb-1">
        <h1 className="font-display text-2xl font-semibold">Create your account</h1>
        <Badge tone="primary">{ROLE_LABEL[role]}</Badge>
      </div>
      <p className="text-sm text-text-muted mb-6">
        Welcome to Dwindle. Let&apos;s get you set up.
      </p>

      <div className="space-y-3">
        <Input
          required
          type="text"
          placeholder="Full name"
          value={name}
          onChange={(e) => setName(e.target.value)}
        />
        <Input
          required
          type="email"
          placeholder="Work email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          required
          type="password"
          placeholder="Password (min 8 chars)"
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
        <label className="block">
          <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">
            Billing country
          </div>
          <select
            value={country}
            onChange={(e) => setCountry(e.target.value)}
            className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm text-text"
          >
            <option value="US">United States</option>
            <option value="IN">India</option>
            <option value="GB">United Kingdom</option>
            <option value="SG">Singapore</option>
            <option value="AE">United Arab Emirates</option>
            <option value="CA">Canada</option>
            <option value="AU">Australia</option>
            <option value="DE">Germany</option>
            <option value="FR">France</option>
            <option value="OTHER">Other</option>
          </select>
          <div className="text-[10px] text-text-dim mt-1">
            India uses Razorpay (UPI/cards). Other countries use Stripe.
          </div>
        </label>
        <Input
          type="text"
          placeholder="Referral code (optional)"
          value={referral}
          onChange={(e) => setReferral(e.target.value.toUpperCase())}
          maxLength={40}
        />
      </div>

      {err && <p className="mt-3 text-sm text-danger">{err}</p>}

      <Button type="submit" size="lg" className="w-full mt-6" disabled={loading}>
        {loading ? "Creating…" : "Continue"}
      </Button>

      <p className="mt-5 text-xs text-text-dim text-center">
        Already have an account?{" "}
        <Link href="/login" className="text-primary hover:underline">
          Sign in
        </Link>
      </p>
    </form>
  );
}

export default function SignupPage() {
  return (
    <div className="min-h-screen bg-bg flex flex-col">
      <header className="px-8 py-6">
        <Logo />
      </header>
      <main className="flex-1 flex items-center justify-center px-6">
        <Suspense
          fallback={
            <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 h-80 animate-pulse" />
          }
        >
          <SignupForm />
        </Suspense>
      </main>
    </div>
  );
}
