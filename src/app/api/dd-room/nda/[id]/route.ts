import { NextResponse, type NextRequest } from "next/server";
import mongoose from "mongoose";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { NDA } from "@/models/DDRoom";
import { Startup } from "@/models/Startup";
import { fetchObject } from "@/lib/storage/r2";
import { toId } from "@/server/actions/_util";

// Re-download a signed NDA PDF. Only the signer or the startup founder/owner
// is allowed. 404 on any failure.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await auth();
  if (!session?.user?.id || !mongoose.Types.ObjectId.isValid(id)) {
    return new NextResponse("Not Found", { status: 404 });
  }
  await connectDB();

  const nda = await NDA.findById(id).lean<{
    _id: unknown;
    startup?: unknown;
    user?: unknown;
    signedPdfKey?: string;
  }>();
  if (!nda || !nda.signedPdfKey) return new NextResponse("Not Found", { status: 404 });

  const signerId = toId(nda.user);
  if (signerId !== session.user.id) {
    const startup = await Startup.findById(toId(nda.startup))
      .select("owner founders")
      .lean<{ owner?: unknown; founders?: unknown[] }>();
    const ownerId = toId(startup?.owner);
    const founders = (startup?.founders ?? []).map(toId);
    if (ownerId !== session.user.id && !founders.includes(session.user.id)) {
      return new NextResponse("Not Found", { status: 404 });
    }
  }

  const obj = await fetchObject(nda.signedPdfKey);
  return new NextResponse(new Uint8Array(obj.body), {
    status: 200,
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="nda-${toId(nda._id)}.pdf"`,
      "Cache-Control": "private, no-store",
    },
  });
}
