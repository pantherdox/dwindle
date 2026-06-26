import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// Phase 6.8 — render a GST invoice doc as a PDF. Pure formatter; the caller
// has already loaded the Invoice with whatever joins it wants.
export type InvoicePDFData = {
  invoiceNumber: string;
  issuedAt: Date;
  currency: string;
  subtotal: number;
  platformFee: number;
  gstRate: number;
  gstAmount: number;
  total: number;
  professionalName: string;
  professionalGSTIN: string;
  professionalAddress: string;
  clientName: string;
  lines: { description: string; amount: number; sacCode: string }[];
};

export async function renderInvoicePDF(inv: InvoicePDFData): Promise<Uint8Array> {
  const pdf = await PDFDocument.create();
  const page = pdf.addPage([595, 842]); // A4
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const fmt = (n: number) => `${inv.currency === "USD" ? "$" : "₹"}${n.toLocaleString("en-IN")}`;

  let y = 800;
  page.drawText("TAX INVOICE", { x: 40, y, size: 18, font: bold, color: rgb(0, 0, 0) });
  page.drawText(`Invoice: ${inv.invoiceNumber}`, { x: 380, y, size: 10, font });
  y -= 16;
  page.drawText(`Date: ${new Date(inv.issuedAt).toDateString()}`, { x: 380, y, size: 10, font });

  y -= 40;
  page.drawText("FROM", { x: 40, y, size: 9, font: bold });
  page.drawText("TO", { x: 320, y, size: 9, font: bold });
  y -= 14;
  page.drawText(inv.professionalName, { x: 40, y, size: 11, font: bold });
  page.drawText(inv.clientName, { x: 320, y, size: 11, font: bold });
  y -= 14;
  if (inv.professionalGSTIN) {
    page.drawText(`GSTIN: ${inv.professionalGSTIN}`, { x: 40, y, size: 10, font });
  }
  y -= 14;
  if (inv.professionalAddress) {
    page.drawText(inv.professionalAddress.slice(0, 80), { x: 40, y, size: 10, font });
  }

  y -= 40;
  page.drawText("Description", { x: 40, y, size: 10, font: bold });
  page.drawText("SAC", { x: 380, y, size: 10, font: bold });
  page.drawText("Amount", { x: 480, y, size: 10, font: bold });
  y -= 4;
  page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5 });
  y -= 16;
  for (const line of inv.lines) {
    page.drawText((line.description ?? "Service").slice(0, 50), { x: 40, y, size: 10, font });
    page.drawText(line.sacCode || "—", { x: 380, y, size: 10, font });
    page.drawText(fmt(line.amount), { x: 480, y, size: 10, font });
    y -= 16;
  }

  y -= 20;
  page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 0.5 });
  y -= 20;
  const taxable = inv.subtotal - inv.platformFee;
  const rows: [string, string][] = [
    ["Subtotal (service fee)", fmt(inv.subtotal)],
    ["Dwindle platform fee", `- ${fmt(inv.platformFee)}`],
    ["Taxable value", fmt(taxable)],
    [`GST @ ${inv.gstRate}%`, fmt(inv.gstAmount)],
  ];
  for (const [k, v] of rows) {
    page.drawText(k, { x: 40, y, size: 10, font });
    page.drawText(v, { x: 480, y, size: 10, font });
    y -= 16;
  }
  y -= 10;
  page.drawLine({ start: { x: 40, y }, end: { x: 555, y }, thickness: 1 });
  y -= 20;
  page.drawText("Total", { x: 40, y, size: 12, font: bold });
  page.drawText(fmt(inv.total), { x: 480, y, size: 12, font: bold });

  y -= 60;
  page.drawText("This is an electronically generated invoice. No signature required.", {
    x: 40,
    y,
    size: 8,
    font,
    color: rgb(0.5, 0.5, 0.5),
  });

  return pdf.save();
}
