"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitCAVerification } from "@/server/actions/verification";
import type { VerificationView } from "@/server/actions/verification";

export function CAVerificationForm({ initial }: { initial: VerificationView }) {
  const router = useRouter();
  const [icaiNumber, setIcai] = useState(initial.fields.icaiNumber ?? "");
  const [icaiLookupUrl, setLookup] = useState(initial.fields.icaiLookupUrl ?? "");
  const [practiceCertificateUrl, setCert] = useState(
    initial.docs.find((d) => d.type === "practice_certificate")?.url ?? ""
  );
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    setError(null);
    if (!practiceCertificateUrl) {
      setError("Practice certificate URL is required.");
      return;
    }
    start(async () => {
      try {
        await submitCAVerification({
          icaiNumber,
          icaiLookupUrl: icaiLookupUrl || undefined,
          practiceCertificateUrl,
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
        <h2 className="font-semibold">ICAI verification</h2>
        <p className="text-xs text-text-muted mt-1">
          Paste a link to your ICAI public lookup so a reviewer can re-verify anytime.
        </p>
      </CardHeader>
      <CardBody className="space-y-4">
        <Field
          label="ICAI membership number"
          required
          value={icaiNumber}
          onChange={setIcai}
          placeholder="123456"
        />
        <Field
          label="ICAI public lookup URL"
          value={icaiLookupUrl}
          onChange={setLookup}
          placeholder="https://www.icai.org/post.html?member_no=…"
        />
        <Field
          label="Practice certificate URL"
          required
          value={practiceCertificateUrl}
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
