"use client";
//
// Phase 7.1 — Razorpay Checkout modal opener.
//
// The SDK is loaded lazily; on success we navigate to `returnUrl`. We don't
// trust the in-page success callback to settle state — the webhook does that
// — but we use it to redirect with a UX-friendly status flag.

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, AlertTriangle } from "lucide-react";
import { Card, CardBody } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

declare global {
  interface Window {
    Razorpay?: new (opts: Record<string, unknown>) => { open: () => void };
  }
}

type Props = {
  keyId: string;
  orderId: string;
  name: string;
  description: string;
  prefill: { name: string; email: string };
  notes: Record<string, string>;
  returnUrl: string;
};

export function RazorpayOpener(props: Props) {
  const router = useRouter();
  const [err, setErr] = useState<string | null>(null);
  const opened = useRef(false);

  useEffect(() => {
    if (opened.current) return;
    opened.current = true;
    if (!props.keyId) {
      setErr("Payments are not configured. Set RAZORPAY_KEY_ID and try again.");
      return;
    }
    const open = () => {
      if (!window.Razorpay) {
        setErr("Could not load the payment SDK. Refresh and try again.");
        return;
      }
      const rzp = new window.Razorpay({
        key: props.keyId,
        order_id: props.orderId,
        name: props.name,
        description: props.description,
        prefill: props.prefill,
        notes: props.notes,
        handler: () => {
          // The webhook is the source of truth; we just bounce the user.
          router.push(`${props.returnUrl}?paid=1`);
        },
        modal: {
          ondismiss: () => router.push(`${props.returnUrl}?paid=0`),
        },
        theme: { color: "#8B5CF6" },
      });
      rzp.open();
    };

    if (window.Razorpay) {
      open();
      return;
    }
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/checkout.js";
    script.async = true;
    script.onload = open;
    script.onerror = () => setErr("Could not load the payment SDK.");
    document.body.appendChild(script);
  }, [props, router]);

  return (
    <div className="px-6 py-12 max-w-md mx-auto">
      <Card>
        <CardBody className="space-y-3 text-center">
          {err ? (
            <>
              <AlertTriangle className="text-danger mx-auto" size={28} />
              <div className="text-sm text-danger">{err}</div>
              <Button variant="outline" onClick={() => router.push(props.returnUrl)}>
                Back
              </Button>
            </>
          ) : (
            <>
              <Loader2 className="animate-spin text-primary mx-auto" size={28} />
              <div className="font-display text-lg">Opening Razorpay…</div>
              <p className="text-xs text-text-muted">
                If the payment window doesn't appear, your browser may be
                blocking pop-ups.
              </p>
            </>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
