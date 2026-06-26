"use client";
import { Suspense, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { signIn } from "next-auth/react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

function LoginForm() {
  const router = useRouter();
  const params = useSearchParams();
  const [email, setEmail] = useState(params.get("email") || "");
  const [password, setPassword] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null);
    setLoading(true);
    const res = await signIn("credentials", { email, password, redirect: false });
    setLoading(false);
    if (!res || res.error) {
      setErr("Invalid email or password");
      return;
    }
    const next = params.get("next");
    router.push(next && next.startsWith("/") ? next : "/home");
  }

  return (
    <form
      onSubmit={onSubmit}
      className="w-full max-w-md rounded-2xl border border-border bg-surface p-8"
    >
      <h1 className="font-display text-2xl font-semibold mb-1">Welcome back</h1>
      <p className="text-sm text-text-muted mb-6">Sign in to your Dwindle account.</p>

      <div className="space-y-3">
        <Input
          required
          type="email"
          placeholder="Email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
        <Input
          required
          type="password"
          placeholder="Password"
          value={password}
          onChange={(e) => setPassword(e.target.value)}
        />
      </div>

      {err && <p className="mt-3 text-sm text-danger">{err}</p>}

      <Button type="submit" size="lg" className="w-full mt-6" disabled={loading}>
        {loading ? "Signing in…" : "Sign in"}
      </Button>

      <p className="mt-5 text-xs text-text-dim text-center">
        New to Dwindle?{" "}
        <Link href="/onboarding" className="text-primary hover:underline">
          Create an account
        </Link>
      </p>
    </form>
  );
}

export default function LoginPage() {
  return (
    <div className="min-h-screen bg-bg flex flex-col">
      <header className="px-8 py-6">
        <Logo />
      </header>
      <main className="flex-1 flex items-center justify-center px-6">
        <Suspense
          fallback={
            <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-8 h-72 animate-pulse" />
          }
        >
          <LoginForm />
        </Suspense>
      </main>
    </div>
  );
}
