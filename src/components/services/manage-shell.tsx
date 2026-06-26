"use client";
import { useState, useTransition } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { Plus, X, Save, AlertTriangle, ShieldCheck, Trash2, Calendar, FileText, Edit3 } from "lucide-react";
import { PageGrid } from "@/components/layout/page-grid";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input, Textarea } from "@/components/ui/input";
import { cn } from "@/lib/cn";
import type { ServiceCardDTO } from "@/server/actions/services";
import {
  upsertService,
  setServiceStatus,
  deleteService,
  saveAvailability,
  disconnectGoogleCalendar,
} from "@/server/actions/services";

type Availability = {
  timezone: string;
  slotMinutes: number;
  rules: { dayOfWeek: number; startMinute: number; endMinute: number }[];
  blocked: { date: string; reason: string }[];
  googleCalendarConnected: boolean;
};

type Tab = "services" | "availability" | "billing";

export function ServicesManageShell({
  services,
  availability,
  verified,
  hasGSTIN,
}: {
  services: ServiceCardDTO[];
  availability: Availability;
  verified: boolean;
  hasGSTIN: boolean;
}) {
  const [tab, setTab] = useState<Tab>("services");
  const sp = useSearchParams();
  const gcal = sp.get("gcal");

  return (
    <PageGrid>
      <div className="flex items-center justify-between gap-4 flex-wrap">
        <div>
          <h1 className="font-display text-3xl font-semibold">Manage marketplace</h1>
          <p className="text-sm text-text-muted mt-1">
            Publish services, set availability, and accept bookings from founders.
          </p>
        </div>
      </div>

      {gcal === "connected" && (
        <Card className="border-accent/40 bg-accent/10">
          <CardBody className="text-sm text-accent">
            Google Calendar connected — busy times will hide bookable slots automatically.
          </CardBody>
        </Card>
      )}
      {gcal && gcal !== "connected" && (
        <Card className="border-warning/40 bg-warning/10">
          <CardBody className="text-sm text-warning">
            Google Calendar setup didn&apos;t complete ({gcal}). Try again or skip — your weekly rules still work.
          </CardBody>
        </Card>
      )}

      {!verified && (
        <Card className="border-warning/40 bg-warning/10">
          <CardBody className="flex items-start gap-3 text-sm">
            <ShieldCheck size={18} className="text-warning shrink-0 mt-0.5" />
            <div className="flex-1">
              Verify your profile to publish services to the marketplace. Drafts are fine in the meantime.
              <div className="mt-2">
                <Link href="/settings/verification" className="text-warning underline">
                  Open verification →
                </Link>
              </div>
            </div>
          </CardBody>
        </Card>
      )}

      <div className="inline-flex rounded-xl border border-border bg-surface p-1">
        {(["services", "availability", "billing"] as Tab[]).map((t) => (
          <button
            key={t}
            onClick={() => setTab(t)}
            className={cn(
              "px-4 h-9 text-sm rounded-lg capitalize transition",
              tab === t ? "bg-bg-elevated text-text" : "text-text-muted hover:text-text"
            )}
          >
            {t}
          </button>
        ))}
      </div>

      {tab === "services" && <ServicesTab services={services} verified={verified} />}
      {tab === "availability" && <AvailabilityTab initial={availability} />}
      {tab === "billing" && <BillingTab hasGSTIN={hasGSTIN} />}
    </PageGrid>
  );
}

function ServicesTab({ services, verified }: { services: ServiceCardDTO[]; verified: boolean }) {
  const [editing, setEditing] = useState<ServiceCardDTO | null>(null);
  const [creating, setCreating] = useState(false);

  if (editing || creating) {
    return (
      <ServiceEditor
        initial={editing}
        verified={verified}
        onClose={() => {
          setEditing(null);
          setCreating(false);
        }}
      />
    );
  }

  return (
    <div className="space-y-4">
      <Button onClick={() => setCreating(true)} size="md">
        <Plus size={14} /> Add service
      </Button>
      {services.length === 0 ? (
        <Card className="p-10 text-center text-text-muted">
          You haven't published any services yet.
        </Card>
      ) : (
        <div className="grid md:grid-cols-2 gap-4">
          {services.map((s) => (
            <ServiceRow key={s.id} svc={s} verified={verified} onEdit={() => setEditing(s)} />
          ))}
        </div>
      )}
    </div>
  );
}

function ServiceRow({
  svc,
  verified,
  onEdit,
}: {
  svc: ServiceCardDTO;
  verified: boolean;
  onEdit: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  function publishToggle() {
    setErr(null);
    start(async () => {
      try {
        await setServiceStatus({
          id: svc.id,
          status: svc.status === "published" ? "draft" : "published",
        });
        router.refresh();
      } catch (e) {
        const msg = (e as Error).message;
        setErr(msg === "KYC_REQUIRED" ? "Get verified before publishing." : "Could not change status.");
      }
    });
  }

  function remove() {
    if (!confirm("Delete this service? Active bookings prevent deletion.")) return;
    start(async () => {
      try {
        await deleteService(svc.id);
        router.refresh();
      } catch (e) {
        setErr(
          (e as Error).message === "HAS_ACTIVE_BOOKINGS"
            ? "Has active bookings — archive instead."
            : "Could not delete."
        );
      }
    });
  }

  return (
    <Card className="p-5 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="font-display text-lg font-semibold truncate">{svc.title}</div>
          <div className="flex items-center gap-2 mt-1">
            <Badge tone={svc.status === "published" ? "accent" : "neutral"} className="capitalize">
              {svc.status}
            </Badge>
            <Badge tone="primary" className="capitalize">
              {svc.pricingModel}
            </Badge>
            <span className="text-sm font-semibold text-text">{svc.priceFormatted}</span>
          </div>
        </div>
      </div>
      {svc.description && (
        <p className="text-xs text-text-muted line-clamp-2">{svc.description}</p>
      )}
      {err && (
        <div className="text-[11px] text-danger flex items-center gap-1.5">
          <AlertTriangle size={12} /> {err}
        </div>
      )}
      <div className="flex items-center justify-between mt-auto pt-3 border-t border-border">
        <div className="text-[11px] text-text-dim">
          {svc.bookingsCount} bookings · {svc.ratingCount} reviews
        </div>
        <div className="flex items-center gap-2">
          <Button variant="ghost" size="sm" onClick={onEdit} disabled={pending}>
            <Edit3 size={12} /> Edit
          </Button>
          <Button
            variant={svc.status === "published" ? "outline" : "primary"}
            size="sm"
            onClick={publishToggle}
            disabled={pending || (svc.status !== "published" && !verified)}
          >
            {svc.status === "published" ? "Unpublish" : "Publish"}
          </Button>
          <Button variant="ghost" size="sm" onClick={remove} disabled={pending}>
            <Trash2 size={12} className="text-danger" />
          </Button>
        </div>
      </div>
    </Card>
  );
}

function ServiceEditor({
  initial,
  verified,
  onClose,
}: {
  initial: ServiceCardDTO | null;
  verified: boolean;
  onClose: () => void;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [draft, setDraft] = useState({
    title: initial?.title ?? "",
    description: initial?.description ?? "",
    pricingModel: (initial?.pricingModel ?? "fixed") as "fixed" | "hourly" | "retainer",
    price: initial?.price ?? 0,
    currency: (initial?.currency ?? "INR") as "INR" | "USD",
    durationDays: initial?.durationDays ?? 7,
    category: initial?.category ?? "",
    deliverables: initial?.deliverables ?? [],
  });
  const [delDraft, setDelDraft] = useState("");

  function addDeliverable() {
    if (!delDraft.trim()) return;
    setDraft({ ...draft, deliverables: [...draft.deliverables, delDraft.trim()] });
    setDelDraft("");
  }

  function save(publish: boolean) {
    setErr(null);
    if (!draft.title || draft.price <= 0) {
      setErr("Title and price are required.");
      return;
    }
    start(async () => {
      try {
        const { id } = await upsertService({
          id: initial?.id,
          title: draft.title,
          description: draft.description,
          pricingModel: draft.pricingModel,
          price: draft.price,
          currency: draft.currency,
          durationDays: draft.durationDays,
          category: draft.category,
          deliverables: draft.deliverables,
        });
        if (publish) {
          await setServiceStatus({ id, status: "published" });
        }
        router.refresh();
        onClose();
      } catch (e) {
        const msg = (e as Error).message;
        setErr(msg === "KYC_REQUIRED" ? "Verify your profile before publishing." : "Could not save.");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-semibold">
            {initial ? "Edit service" : "New service"}
          </h2>
          <Button variant="ghost" size="sm" onClick={onClose}>
            <X size={14} /> Close
          </Button>
        </div>
      </CardHeader>
      <CardBody className="space-y-4">
        <Field label="Title">
          <Input
            value={draft.title}
            onChange={(e) => setDraft({ ...draft, title: e.target.value })}
            placeholder="Startup Incorporation (Pvt Ltd)"
          />
        </Field>
        <Field label="Description">
          <Textarea
            rows={5}
            value={draft.description}
            onChange={(e) => setDraft({ ...draft, description: e.target.value })}
            placeholder="What's included, prerequisites, deliverables…"
          />
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Pricing model">
            <div className="inline-flex rounded-lg border border-border bg-surface p-1 w-full">
              {(["fixed", "hourly", "retainer"] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setDraft({ ...draft, pricingModel: p })}
                  className={cn(
                    "flex-1 h-8 text-xs rounded-md capitalize transition",
                    draft.pricingModel === p
                      ? "bg-bg-elevated text-text"
                      : "text-text-muted hover:text-text"
                  )}
                >
                  {p}
                </button>
              ))}
            </div>
          </Field>
          <Field label="Currency">
            <div className="inline-flex rounded-lg border border-border bg-surface p-1 w-full">
              {(["INR", "USD"] as const).map((c) => (
                <button
                  key={c}
                  type="button"
                  onClick={() => setDraft({ ...draft, currency: c })}
                  className={cn(
                    "flex-1 h-8 text-xs rounded-md transition",
                    draft.currency === c
                      ? "bg-bg-elevated text-text"
                      : "text-text-muted hover:text-text"
                  )}
                >
                  {c}
                </button>
              ))}
            </div>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label={`Price (${draft.currency})`}>
            <Input
              type="number"
              value={draft.price || ""}
              onChange={(e) => setDraft({ ...draft, price: Number(e.target.value) })}
              placeholder="15000"
            />
          </Field>
          <Field
            label={
              draft.pricingModel === "retainer"
                ? "Cycle length (days)"
                : draft.pricingModel === "fixed"
                ? "SLA (days)"
                : "Estimated hours"
            }
          >
            <Input
              type="number"
              value={draft.durationDays || ""}
              onChange={(e) => setDraft({ ...draft, durationDays: Number(e.target.value) })}
              placeholder="7"
            />
          </Field>
        </div>
        <Field label="Category (optional)">
          <Input
            value={draft.category}
            onChange={(e) => setDraft({ ...draft, category: e.target.value })}
            placeholder="incorporation, tax, fundraising…"
          />
        </Field>
        <Field label="Deliverables">
          <div className="flex items-center gap-2">
            <Input
              value={delDraft}
              onChange={(e) => setDelDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  addDeliverable();
                }
              }}
              placeholder="MOA + AOA filing"
            />
            <Button type="button" variant="secondary" onClick={addDeliverable}>
              <Plus size={14} />
            </Button>
          </div>
          {draft.deliverables.length > 0 && (
            <ul className="mt-2 space-y-1">
              {draft.deliverables.map((d, i) => (
                <li key={i} className="flex items-center justify-between gap-2 text-sm">
                  <span className="text-text-muted">{d}</span>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft({
                        ...draft,
                        deliverables: draft.deliverables.filter((_, j) => j !== i),
                      })
                    }
                    className="text-text-dim hover:text-danger"
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </Field>
        {err && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            {err}
          </div>
        )}
        <div className="flex items-center justify-end gap-2 pt-2 border-t border-border">
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button variant="secondary" onClick={() => save(false)} disabled={pending}>
            <Save size={14} /> Save draft
          </Button>
          <Button onClick={() => save(true)} disabled={pending || !verified}>
            Save & publish
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function AvailabilityTab({ initial }: { initial: Availability }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [timezone, setTimezone] = useState(initial.timezone);
  const [slotMinutes, setSlotMinutes] = useState(initial.slotMinutes);
  const [rules, setRules] = useState(initial.rules);
  const [blocked, setBlocked] = useState(initial.blocked);
  const [blockDate, setBlockDate] = useState("");
  const [blockReason, setBlockReason] = useState("");

  function toggleDay(dow: number, start: number, end: number) {
    const has = rules.find((r) => r.dayOfWeek === dow);
    if (has) {
      setRules(rules.filter((r) => r.dayOfWeek !== dow));
    } else {
      setRules([...rules, { dayOfWeek: dow, startMinute: start, endMinute: end }]);
    }
  }

  function updateWindow(dow: number, key: "startMinute" | "endMinute", value: number) {
    setRules(rules.map((r) => (r.dayOfWeek === dow ? { ...r, [key]: value } : r)));
  }

  function addBlock() {
    if (!blockDate) return;
    setBlocked([...blocked, { date: blockDate, reason: blockReason }]);
    setBlockDate("");
    setBlockReason("");
  }

  function save() {
    setErr(null);
    start(async () => {
      try {
        await saveAvailability({ timezone, slotMinutes, rules, blocked });
        router.refresh();
      } catch (e) {
        setErr((e as Error).message === "BAD_RULE_WINDOW" ? "End must be after start." : "Could not save.");
      }
    });
  }

  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold flex items-center gap-2">
          <Calendar size={18} /> Weekly availability
        </h2>
      </CardHeader>
      <CardBody className="space-y-5">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Timezone">
            <Input value={timezone} onChange={(e) => setTimezone(e.target.value)} />
          </Field>
          <Field label="Slot length (minutes)">
            <Input
              type="number"
              value={slotMinutes}
              onChange={(e) => setSlotMinutes(Number(e.target.value))}
            />
          </Field>
        </div>
        <div className="space-y-2">
          {(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const).map((label, i) => {
            const rule = rules.find((r) => r.dayOfWeek === i);
            return (
              <div key={label} className="flex items-center gap-3 border border-border rounded-lg px-3 h-12">
                <button
                  type="button"
                  onClick={() => toggleDay(i, 600, 1080)}
                  className={cn(
                    "h-7 w-12 rounded-md text-xs font-medium transition",
                    rule ? "bg-primary text-white" : "bg-surface-2 text-text-muted"
                  )}
                >
                  {label}
                </button>
                {rule ? (
                  <div className="flex items-center gap-2 text-sm">
                    <TimeInput
                      value={rule.startMinute}
                      onChange={(v) => updateWindow(i, "startMinute", v)}
                    />
                    <span className="text-text-dim">to</span>
                    <TimeInput
                      value={rule.endMinute}
                      onChange={(v) => updateWindow(i, "endMinute", v)}
                    />
                  </div>
                ) : (
                  <span className="text-xs text-text-dim">Unavailable</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="space-y-2">
          <div className="text-xs uppercase tracking-wider text-text-dim">Blocked dates</div>
          <div className="flex items-center gap-2">
            <Input
              type="date"
              value={blockDate}
              onChange={(e) => setBlockDate(e.target.value)}
              className="max-w-44"
            />
            <Input
              placeholder="Reason (optional)"
              value={blockReason}
              onChange={(e) => setBlockReason(e.target.value)}
            />
            <Button variant="secondary" onClick={addBlock}>
              <Plus size={14} /> Block
            </Button>
          </div>
          {blocked.length > 0 && (
            <ul className="text-sm space-y-1">
              {blocked.map((b, i) => (
                <li key={i} className="flex items-center justify-between border-b border-border py-1">
                  <span>
                    <span className="text-text">{b.date}</span>
                    {b.reason && <span className="text-text-dim"> — {b.reason}</span>}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBlocked(blocked.filter((_, j) => j !== i))}
                    className="text-text-dim hover:text-danger"
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
        {err && (
          <div className="text-xs text-danger flex items-start gap-2">
            <AlertTriangle size={14} className="shrink-0 mt-0.5" />
            {err}
          </div>
        )}
        <div className="flex items-center justify-between gap-2 pt-2 border-t border-border flex-wrap">
          <GoogleCalendarToggle connected={initial.googleCalendarConnected} />
          <Button onClick={save} disabled={pending}>
            <Save size={14} /> Save availability
          </Button>
        </div>
      </CardBody>
    </Card>
  );
}

function GoogleCalendarToggle({ connected }: { connected: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  if (connected) {
    return (
      <div className="flex items-center gap-2 text-xs">
        <span className="inline-flex items-center gap-1.5 text-accent">
          <span className="h-2 w-2 rounded-full bg-accent" /> Google Calendar synced
        </span>
        <Button
          variant="ghost"
          size="sm"
          onClick={() =>
            start(async () => {
              await disconnectGoogleCalendar();
              router.refresh();
            })
          }
          disabled={pending}
        >
          Disconnect
        </Button>
      </div>
    );
  }
  return (
    <a
      href="/api/auth/google-calendar/start"
      className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-border-strong text-sm text-text hover:bg-surface-2"
    >
      <Calendar size={14} /> Connect Google Calendar
    </a>
  );
}

function BillingTab({ hasGSTIN }: { hasGSTIN: boolean }) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-xl font-semibold flex items-center gap-2">
          <FileText size={18} /> Billing & invoices
        </h2>
      </CardHeader>
      <CardBody className="space-y-3 text-sm">
        <p className="text-text-muted">
          GST-compliant invoices auto-generate on booking completion. Your GSTIN is captured once
          on your verification profile and reused across every invoice.
        </p>
        <div className="rounded-lg border border-border p-4 flex items-center justify-between">
          <div>
            <div className="font-medium">GSTIN on file</div>
            <div className="text-xs text-text-muted">
              {hasGSTIN ? "Yes — invoices will include your GSTIN." : "Not yet — invoices will issue without GSTIN until added."}
            </div>
          </div>
          <Link href="/settings/billing">
            <Button variant="outline" size="sm">{hasGSTIN ? "Edit" : "Add"} GSTIN</Button>
          </Link>
        </div>
        <p className="text-[11px] text-text-dim">
          Dwindle platform fee: 10% of the booking value, deducted before tax. Stripe Connect
          handles direct payout to your linked bank account.
        </p>
      </CardBody>
    </Card>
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

function TimeInput({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const hh = Math.floor(value / 60);
  const mm = value % 60;
  return (
    <input
      type="time"
      value={`${`${hh}`.padStart(2, "0")}:${`${mm}`.padStart(2, "0")}`}
      onChange={(e) => {
        const [h, m] = e.target.value.split(":").map(Number);
        if (Number.isFinite(h) && Number.isFinite(m)) onChange(h * 60 + m);
      }}
      className="h-8 px-2 rounded border border-border bg-bg-elevated text-sm"
    />
  );
}
