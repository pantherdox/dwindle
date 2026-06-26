"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Save, AlertTriangle, FileText } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { updateBillingInfo } from "@/server/actions/billing";

export function BillingSettingsShell({
  initial,
}: {
  initial: { gstin: string; billingAddress: string };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [gstin, setGstin] = useState(initial.gstin);
  const [address, setAddress] = useState(initial.billingAddress);

  function save() {
    setErr(null);
    setOk(false);
    start(async () => {
      try {
        await updateBillingInfo({ gstin: gstin.trim().toUpperCase(), billingAddress: address });
        setOk(true);
        router.refresh();
      } catch (e) {
        setErr((e as Error).message === "INVALID_GSTIN" ? "GSTIN format looks wrong." : "Could not save.");
      }
    });
  }

  return (
    <div className="px-6 py-6 max-w-2xl mx-auto space-y-4">
      <h1 className="text-2xl font-display">Billing & invoicing</h1>
      <Card>
        <CardHeader>
          <h2 className="font-display text-lg font-semibold flex items-center gap-2">
            <FileText size={18} /> GST details
          </h2>
        </CardHeader>
        <CardBody className="space-y-4">
          <p className="text-sm text-text-muted">
            Captured once, reused on every invoice issued after a booking completes.
          </p>
          <label className="block">
            <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">GSTIN</div>
            <Input
              value={gstin}
              onChange={(e) => setGstin(e.target.value)}
              placeholder="29ABCDE1234F2Z5"
              maxLength={15}
            />
          </label>
          <label className="block">
            <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">Billing address</div>
            <Textarea
              rows={3}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              placeholder="Registered business address as on GST certificate"
            />
          </label>
          {err && (
            <div className="text-xs text-danger flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
            </div>
          )}
          {ok && (
            <div className="text-xs text-accent">Saved.</div>
          )}
          <div className="flex items-center justify-end pt-2 border-t border-border">
            <Button onClick={save} disabled={pending}>
              <Save size={14} /> Save details
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}
