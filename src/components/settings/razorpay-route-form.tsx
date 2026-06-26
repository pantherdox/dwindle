"use client";
//
// Phase 7.4 — Razorpay Route onboarding form.
//
// Collects the minimum business profile Razorpay needs to create a linked
// account. On submit, the server action creates the account and we redirect
// to the Razorpay-hosted KYC dashboard.

import { useState, useTransition } from "react";
import { ArrowUpRight, AlertTriangle } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitRazorpayRouteForm } from "@/server/actions/escrow";

export function RazorpayRouteForm({
  defaults,
  alreadyLinked,
}: {
  defaults: { contactName: string; legalBusinessName: string };
  alreadyLinked: boolean;
}) {
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [legalBusinessName, setLegalBusinessName] = useState(defaults.legalBusinessName);
  const [contactName, setContactName] = useState(defaults.contactName);
  const [phone, setPhone] = useState("");
  const [businessType, setBusinessType] = useState<
    "individual" | "proprietorship" | "partnership" | "private_limited" | "llp"
  >("individual");
  const [street1, setStreet1] = useState("");
  const [street2, setStreet2] = useState("");
  const [city, setCity] = useState("");
  const [state, setState] = useState("");
  const [postalCode, setPostalCode] = useState("");

  function submit() {
    setErr(null);
    start(async () => {
      try {
        const { url } = await submitRazorpayRouteForm({
          legalBusinessName,
          contactName,
          phone,
          businessType,
          street1,
          street2: street2 || undefined,
          city,
          state,
          postalCode,
        });
        window.location.href = url;
      } catch {
        setErr("Could not start onboarding. Check the fields and try again.");
      }
    });
  }

  return (
    <div className="px-6 py-6 max-w-2xl mx-auto space-y-4">
      <h1 className="font-display text-2xl">Razorpay Route onboarding</h1>
      <Card>
        <CardHeader>
          <h2 className="font-display text-lg font-semibold">Business details</h2>
        </CardHeader>
        <CardBody className="space-y-4">
          {alreadyLinked && (
            <div className="rounded-lg border border-info/40 bg-info/10 px-3 py-2 text-xs">
              Looks like you already started onboarding. Submitting this form
              picks up where you left off.
            </div>
          )}
          <Field label="Legal business name">
            <Input value={legalBusinessName} onChange={(e) => setLegalBusinessName(e.target.value)} />
          </Field>
          <Field label="Contact name">
            <Input value={contactName} onChange={(e) => setContactName(e.target.value)} />
          </Field>
          <Field label="Contact phone">
            <Input
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder="+91 9XXXXXXXXX"
            />
          </Field>
          <Field label="Business type">
            <select
              value={businessType}
              onChange={(e) => setBusinessType(e.target.value as typeof businessType)}
              className="h-10 w-full rounded-lg border border-border bg-bg-elevated px-3 text-sm text-text"
            >
              <option value="individual">Individual</option>
              <option value="proprietorship">Proprietorship</option>
              <option value="partnership">Partnership</option>
              <option value="private_limited">Private Limited</option>
              <option value="llp">LLP</option>
            </select>
          </Field>
          <Field label="Registered street address">
            <Input value={street1} onChange={(e) => setStreet1(e.target.value)} />
          </Field>
          <Field label="Apt / suite / floor (optional)">
            <Input value={street2} onChange={(e) => setStreet2(e.target.value)} />
          </Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="City">
              <Input value={city} onChange={(e) => setCity(e.target.value)} />
            </Field>
            <Field label="State">
              <Input value={state} onChange={(e) => setState(e.target.value)} />
            </Field>
            <Field label="PIN">
              <Input
                value={postalCode}
                onChange={(e) => setPostalCode(e.target.value)}
                maxLength={6}
              />
            </Field>
          </div>
          {err && (
            <div className="text-xs text-danger flex items-start gap-2">
              <AlertTriangle size={14} className="shrink-0 mt-0.5" /> {err}
            </div>
          )}
          <div className="flex items-center justify-end pt-2 border-t border-border">
            <Button onClick={submit} disabled={pending}>
              Continue to Razorpay KYC <ArrowUpRight size={14} />
            </Button>
          </div>
        </CardBody>
      </Card>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <div className="text-xs uppercase tracking-wider text-text-dim mb-1.5">{label}</div>
      {children}
    </label>
  );
}
