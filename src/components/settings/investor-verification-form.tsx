"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { submitInvestorVerification } from "@/server/actions/verification";
import type { VerificationView } from "@/server/actions/verification";

const TYPES = [
  { value: "angel", label: "Angel" },
  { value: "vc", label: "VC" },
  { value: "syndicate", label: "Syndicate" },
  { value: "family-office", label: "Family Office" },
] as const;

export function InvestorVerificationForm({ initial }: { initial: VerificationView }) {
  const router = useRouter();
  const [investorType, setType] = useState<(typeof TYPES)[number]["value"]>(
    (initial.fields.investorType as (typeof TYPES)[number]["value"]) ?? "angel"
  );
  const [linkedinUrl, setLi] = useState(initial.fields.linkedinUrl ?? "");
  const [linkedinTitle, setLiTitle] = useState(initial.fields.linkedinTitle ?? "");
  const [linkedinCompany, setLiCompany] = useState(initial.fields.linkedinCompany ?? "");
  const [angellistUrl, setAl] = useState(initial.fields.angellistUrl ?? "");
  const [proofOfFundsUrl, setPof] = useState(
    initial.docs.find((d) => d.type === "proof_of_funds")?.url ?? ""
  );
  const [kycUrl, setKycUrl] = useState<string | null>(
    initial.fields.kycInquiryUrl || null
  );
  const [provider, setProvider] = useState<string | null>(initial.autoCheck.provider);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const submit = () => {
    setError(null);
    start(async () => {
      try {
        const r = await submitInvestorVerification({
          investorType,
          linkedinUrl: linkedinUrl || undefined,
          linkedinTitle: linkedinTitle || undefined,
          linkedinCompany: linkedinCompany || undefined,
          angellistUrl: angellistUrl || undefined,
          proofOfFundsUrl: proofOfFundsUrl || undefined,
        });
        setKycUrl(r.kycUrl);
        setProvider(r.provider);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to submit");
      }
    });
  };

  return (
    <Card>
      <CardHeader>
        <h2 className="font-semibold">Investor KYC + accreditation</h2>
        <p className="text-xs text-text-muted mt-1">
          We use {provider === "persona" ? "Persona" : provider === "onfido" ? "Onfido" : "an approved KYC partner"} for identity and accreditation. LinkedIn and AngelList give context for manual review.
        </p>
      </CardHeader>
      <CardBody className="space-y-4">
        <div>
          <div className="text-xs font-medium text-text-muted mb-2">Investor type *</div>
          <div className="flex flex-wrap gap-2">
            {TYPES.map((t) => (
              <button
                key={t.value}
                onClick={() => setType(t.value)}
                type="button"
                className={
                  "px-3 h-8 rounded-md text-xs font-mono uppercase " +
                  (investorType === t.value
                    ? "bg-primary text-white"
                    : "bg-surface-2 text-text-muted hover:text-text")
                }
              >
                {t.label}
              </button>
            ))}
          </div>
        </div>

        <Field
          label="LinkedIn profile URL"
          value={linkedinUrl}
          onChange={setLi}
          placeholder="https://www.linkedin.com/in/…"
          hint="We use LinkedIn OAuth when available, otherwise we'll verify manually."
        />
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <Field label="Title" value={linkedinTitle} onChange={setLiTitle} placeholder="Partner" />
          <Field label="Current firm" value={linkedinCompany} onChange={setLiCompany} placeholder="Sequoia" />
        </div>
        <Field
          label="AngelList profile URL"
          value={angellistUrl}
          onChange={setAl}
          placeholder="https://angel.co/u/…"
          hint="We'll scrape public profile data to cross-check."
        />
        <Field
          label="Proof of funds URL (optional)"
          value={proofOfFundsUrl}
          onChange={setPof}
          placeholder="https://drive.google.com/…"
        />
        {error && <p className="text-xs text-danger">{error}</p>}
        <div className="flex items-center gap-3 flex-wrap">
          <Button onClick={submit} disabled={pending}>
            {pending
              ? "Starting KYC…"
              : initial.status === "rejected"
              ? "Resubmit"
              : "Start KYC"}
          </Button>
          {kycUrl && (
            <a
              href={kycUrl}
              target="_blank"
              rel="noreferrer"
              className="text-xs text-accent underline"
            >
              Open {provider === "persona" ? "Persona" : "Onfido"} flow ↗
            </a>
          )}
          {provider === "manual" && (
            <span className="text-xs text-text-dim">
              No KYC provider configured — your submission has been queued for manual review.
            </span>
          )}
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
  hint,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  placeholder?: string;
  hint?: string;
}) {
  return (
    <label className="block">
      <div className="text-xs font-medium text-text-muted mb-1">{label}</div>
      <Input value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} />
      {hint && <div className="text-xs text-text-dim mt-1">{hint}</div>}
    </label>
  );
}
