// Phase 7.8 — Invoice ledger UI.
//
// Server component — just renders the list it's given. Download links go
// directly to provider-hosted PDFs (Stripe) or our `/api/invoices/[id]` route
// (marketplace).
import { Receipt, Download } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import type { InvoiceListEntry } from "@/server/actions/invoices";

function fmt(amount: number, currency: string) {
  const major = amount / 100;
  if (currency === "INR") return `₹${major.toLocaleString("en-IN")}`;
  if (currency === "USD") return `$${major.toLocaleString("en-US")}`;
  return `${major.toFixed(2)} ${currency}`;
}

export function InvoicesList({ invoices }: { invoices: InvoiceListEntry[] }) {
  return (
    <Card>
      <CardHeader>
        <h2 className="font-display text-lg font-semibold flex items-center gap-2">
          <Receipt size={18} /> Invoices
        </h2>
      </CardHeader>
      <CardBody>
        {invoices.length === 0 ? (
          <p className="text-sm text-text-muted">No invoices yet.</p>
        ) : (
          <ul className="divide-y divide-border -my-3">
            {invoices.map((i) => (
              <li key={i.id} className="py-3 flex items-center gap-3">
                <div className="flex-1 min-w-0">
                  <div className="font-mono text-sm">{i.number}</div>
                  <div className="text-xs text-text-dim">
                    {i.date ? new Date(i.date).toLocaleDateString() : ""} ·{" "}
                    {i.kind === "subscription" ? "Subscription" : "Booking"}
                  </div>
                </div>
                <div className="text-sm font-mono">{fmt(i.total, i.currency)}</div>
                <Badge tone={i.status === "paid" ? "accent" : "warning"}>
                  {i.status}
                </Badge>
                {i.pdfUrl && (
                  <a
                    href={i.pdfUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="text-xs text-text-muted hover:text-text inline-flex items-center gap-1"
                  >
                    <Download size={12} /> PDF
                  </a>
                )}
              </li>
            ))}
          </ul>
        )}
      </CardBody>
    </Card>
  );
}
