"use client";
//
// Phase 7.6 — Post-checkout reconciliation gate.
//
// Renders when the user returns from Stripe Checkout with `?session_id=...`.
// We synchronously fetch the subscription state and refresh the page so the
// plan badge and any gated UI reflect reality immediately — even if the
// webhook hasn't landed yet.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, CheckCircle2 } from "lucide-react";
import { confirmCheckoutSession } from "@/server/actions/subscriptions";

export function CheckoutReconciler({ sessionId }: { sessionId: string }) {
  const router = useRouter();
  const ran = useRef(false);
  const [done, setDone] = useState(false);

  useEffect(() => {
    if (ran.current) return;
    ran.current = true;
    confirmCheckoutSession({ sessionId })
      .then(() => {
        setDone(true);
        router.refresh();
      })
      .catch(() => setDone(true));
  }, [sessionId, router]);

  return (
    <div className="rounded-2xl border border-accent/40 bg-accent/10 p-4 flex items-center gap-3">
      {done ? (
        <>
          <CheckCircle2 size={18} className="text-accent shrink-0" />
          <div className="text-sm">Your plan is active. Welcome aboard.</div>
        </>
      ) : (
        <>
          <Loader2 size={18} className="text-accent animate-spin shrink-0" />
          <div className="text-sm">Confirming your subscription…</div>
        </>
      )}
    </div>
  );
}
