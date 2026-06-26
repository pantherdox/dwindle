"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitLawyerVerification } from "@/server/actions/verification";
import type { VerificationView } from "@/server/actions/verification";

export function LawyerVerificationForm({ initial }: { initial: VerificationView }) {
  const router = useRouter();
  const [barRegistration, setReg] = useState(initial.fields.barRegistration ?? "");
  const [barState, setState] = useState(initial.fields.barState ?? "");
  const [barCertificateUrl, setCert] = useState(
    initial.docs.find((d) => d.type === "bar_certificate")?.url ?? ""
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    setError(null);
    if (!barCertificateUrl) {
      setError("Certificate URL is required.");
      return;
    }
    start(async () => {
      try {
        await submitLawyerVerification({
          barRegistration,
          barState,
          barCertificateUrl,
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
        <h2 className="font-semibold">Bar Council verification</h2>
        <p className="text-xs text-text-muted mt-1">
          A reviewer will look up your registration on the state bar database within 60 seconds.
        </p>
      </CardHeader>
      <CardBody className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field
            label="Bar Council registration number"
            required
            value={barRegistration}
            onChange={setReg}
            placeholder="MAH/12345/2018"
          />
          <Field label="State" required value={barState} onChange={setState} placeholder="Maharashtra" />
        </div>
        <Field
          label="Bar certificate URL"
          required
          value={barCertificateUrl}
          onChange={setCert}
          placeholder="https://drive.google.com/…"
        />
        {error && <p className="text-xs text-danger">{error}</p>}
        <Button onClick={submit} disabled={pending}>
          {pending ? "Submitting…" : initial.status === "rejected" ? "Resubmit" : "Submit for review"}
        </Button>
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
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  required?: boolean;
}) {
  return (
    <label className="block">
      <div className="text-xs font-medium text-text-muted mb-1">
        {label}
        {required && <span className="text-danger"> *</span>}
      </div>
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
    </label>
  );
}
