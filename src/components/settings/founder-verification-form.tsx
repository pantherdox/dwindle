"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitFounderVerification } from "@/server/actions/verification";
import type { VerificationView } from "@/server/actions/verification";

export function FounderVerificationForm({ initial }: { initial: VerificationView }) {
  const router = useRouter();
  const [dpiitNumber, setDpiit] = useState(initial.fields.dpiitNumber ?? "");
  const [gst, setGst] = useState(initial.fields.gst ?? "");
  const [ein, setEin] = useState(initial.fields.ein ?? "");
  const [incorporationCertificateUrl, setCert] = useState(
    initial.docs.find((d) => d.type === "incorporation_certificate")?.url ?? ""
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    setError(null);
    if (!incorporationCertificateUrl) {
      setError("Incorporation certificate URL is required.");
      return;
    }
    start(async () => {
      try {
        await submitFounderVerification({
          dpiitNumber: dpiitNumber || undefined,
          gst: gst || undefined,
          ein: ein || undefined,
          incorporationCertificateUrl,
        });
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to submit");
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold">Submit founder documents</h2>
        <p className="text-xs text-text-muted mt-1">
          We auto-cross-check DPIIT recognition numbers when available; everything else goes to our reviewer.
        </p>
      </CardHeader>
      <CardBody className="space-y-4">
        <Field
          label="Incorporation certificate URL"
          required
          value={incorporationCertificateUrl}
          onChange={setCert}
          placeholder="https://drive.google.com/…"
        />
        <Field
          label="DPIIT recognition number (India)"
          value={dpiitNumber}
          onChange={setDpiit}
          placeholder="DIPP123456"
          hint="We'll cross-check this against the DPIIT registry."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="GST number" value={gst} onChange={setGst} placeholder="22AAAAA0000A1Z5" />
          <Field label="EIN (US)" value={ein} onChange={setEin} placeholder="12-3456789" />
        </div>
        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex items-center gap-3">
          <Button onClick={submit} disabled={pending}>
            {pending ? "Submitting…" : initial.status === "rejected" ? "Resubmit" : "Submit for review"}
          </Button>
          <span className="text-xs text-text-dim">Manual review typically &lt; 48h</span>
        </div>
      </CardBody>
    </Card>
  );
}

function Field({
  label,
  value,
  onChange,
  placeholder,
  required,
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
  hint?: string;
}) {
  return (
    <label className="block">
      <div className="text-xs font-medium text-text-muted mb-1">
        {label}
        {required && <span className="text-danger"> *</span>}
      </div>
      <Input
        value={value}
        onChange={(e) => onChange(e.target.value)}
        placeholder={placeholder}
      />
      {hint && <div className="text-xs text-text-dim mt-1">{hint}</div>}
    </label>
  );
}
