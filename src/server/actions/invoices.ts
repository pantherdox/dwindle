"use server";
//
// Phase 7.8 — Invoice listing for the billing UI.
//
// Two sources:
//   1) Marketplace invoices created on booking completion (already exists,
//      Phase 6.8 — see `Invoice` model).
//   2) Subscription invoices issued by the provider. We don't mirror the full
//      provider invoice ledger; we surface a link to the hosted PDF on
//      demand. For each user we list provider invoices via the provider
//      Customer ID — call once per page render.

import { requireAuth, toId } from "./_util";
import { Invoice } from "@/models/Service";
import { User } from "@/models/User";
import { stripe, razorpay } from "@/lib/payments";

export type InvoiceListEntry = {
  id: string;
  kind: "subscription" | "booking";
  date: string;
  number: string;
  total: number;
  currency: string;
  status: string;
  pdfUrl: string;
};

export async function listMyInvoices(): Promise<InvoiceListEntry[]> {
  const ctx = await requireAuth();
  const out: InvoiceListEntry[] = [];

  // Marketplace invoices for bookings where I was the client (founders) or
  // the professional (consultants).
  const local = await Invoice.find({
    $or: [{ client: ctx.userId }, { professional: ctx.userId }],
  })
    .sort({ issuedAt: -1 })
    .limit(50)
    .lean<{
      _id?: unknown;
      invoiceNumber?: string;
      total?: number;
      currency?: string;
      issuedAt?: Date;
      pdfUrl?: string;
    }[]>();
  for (const i of local) {
    out.push({
      id: toId(i._id),
      kind: "booking",
      date: i.issuedAt ? i.issuedAt.toISOString() : "",
      number: i.invoiceNumber ?? "—",
      total: i.total ?? 0,
      currency: i.currency ?? "INR",
      status: "paid",
      pdfUrl: i.pdfUrl ?? `/api/invoices/${toId(i._id)}`,
    });
  }

  // Provider subscription invoices. Best-effort: failure logs and returns
  // just the marketplace rows.
  const me = await User.findById(ctx.userId)
    .select("billing.stripeCustomerId billing.razorpayCustomerId billing.country")
    .lean<{ billing?: { stripeCustomerId?: string; razorpayCustomerId?: string; country?: string } }>();
  const cust = me?.billing;
  try {
    if (cust?.stripeCustomerId) {
      const json = await fetch(
        `https://api.stripe.com/v1/invoices?customer=${cust.stripeCustomerId}&limit=20`,
        { headers: { Authorization: `Bearer ${process.env.STRIPE_SECRET_KEY ?? ""}` } }
      ).then((r) => r.json());
      const list: { id: string; number?: string; total?: number; currency?: string; created?: number; status?: string; invoice_pdf?: string }[] =
        json?.data ?? [];
      for (const i of list) {
        out.push({
          id: i.id,
          kind: "subscription",
          date: i.created ? new Date(i.created * 1000).toISOString() : "",
          number: i.number ?? i.id,
          total: i.total ?? 0,
          currency: (i.currency ?? "usd").toUpperCase(),
          status: i.status ?? "open",
          pdfUrl: i.invoice_pdf ?? "",
        });
      }
    }
  } catch (err) {
    console.error("[invoices] stripe list failed", err);
  }

  out.sort((a, b) => (a.date > b.date ? -1 : 1));
  // touch razorpay so the import isn't accidentally tree-shaken when we add it
  void razorpay;
  void stripe;
  return out;
}
