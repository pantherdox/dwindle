import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Invoice } from "@/models/Service";
import { toId } from "@/server/actions/_util";
import { renderInvoicePDF } from "@/server/marketplace/invoice-pdf";

export const runtime = "nodejs";

// Phase 6.8 — render the GST invoice as a PDF on-the-fly. Access: client,
// professional, or admin only.
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  const session = await auth();
  if (!session?.user?.id) return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });

  const { id } = await ctx.params;
  await connectDB();
  const inv = await Invoice.findById(id)
    .populate({ path: "client", select: "name email" })
    .populate({ path: "professional", select: "name email consultant" })
    .lean<{
      _id: unknown;
      invoiceNumber?: string;
      client?: { _id?: unknown; name?: string; email?: string };
      professional?: { _id?: unknown; name?: string; email?: string; consultant?: { gstin?: string; billingAddress?: string } };
      issuedAt?: Date;
      currency?: string;
      subtotal?: number;
      platformFee?: number;
      gstRate?: number;
      gstAmount?: number;
      total?: number;
      professionalGSTIN?: string;
      professionalName?: string;
      professionalAddress?: string;
      clientName?: string;
      lines?: { description?: string; amount?: number; sacCode?: string }[];
    }>();

  if (!inv) return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });

  const me = session.user.id;
  const allowed =
    toId(inv.client?._id) === me ||
    toId(inv.professional?._id) === me ||
    session.user.role === "admin";
  if (!allowed) return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });

  const bytes = await renderInvoicePDF({
    invoiceNumber: inv.invoiceNumber ?? "—",
    issuedAt: inv.issuedAt ?? new Date(),
    currency: inv.currency ?? "INR",
    subtotal: inv.subtotal ?? 0,
    platformFee: inv.platformFee ?? 0,
    gstRate: inv.gstRate ?? 18,
    gstAmount: inv.gstAmount ?? 0,
    total: inv.total ?? 0,
    professionalName: inv.professionalName ?? inv.professional?.name ?? "Professional",
    professionalGSTIN: inv.professionalGSTIN ?? "",
    professionalAddress: inv.professionalAddress ?? "",
    clientName: inv.clientName ?? inv.client?.name ?? "Client",
    lines: (inv.lines ?? []).map((l) => ({
      description: l.description ?? "Service",
      amount: l.amount ?? 0,
      sacCode: l.sacCode ?? "",
    })),
  });
  return new NextResponse(new Uint8Array(bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename=\"${inv.invoiceNumber ?? "invoice"}.pdf\"`,
      "Cache-Control": "private, max-age=300",
    },
  });
}
