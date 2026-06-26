import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { DDDocument } from "@/models/DDRoom";
import { localPut, storageProvider } from "@/lib/storage/r2";
import { Startup } from "@/models/Startup";
import { toId } from "@/server/actions/_util";

// Dev-only sink that stands in for an R2/S3 presigned PUT. Disabled in
// production *unless* explicitly running on local storage (storageProvider()
// === "local"). Keys are owned by the caller's startup so a different user
// can't overwrite someone else's DD doc.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function PUT(req: NextRequest) {
  if (storageProvider() !== "local") {
    return new NextResponse("Not Found", { status: 404 });
  }
  const session = await auth();
  if (!session?.user?.id) return new NextResponse("Forbidden", { status: 403 });

  const key = req.nextUrl.searchParams.get("key");
  if (!key) return new NextResponse("Missing key", { status: 400 });

  await connectDB();
  const s = await Startup.findOne({
    $or: [{ owner: session.user.id }, { founders: session.user.id }],
  })
    .select("_id")
    .lean<{ _id: unknown }>();
  if (!s || !key.startsWith(`dd/${toId(s._id)}/`)) {
    return new NextResponse("Forbidden", { status: 403 });
  }

  // Verify a matching uploading-state DDDocument row exists for this key —
  // protects against an attacker writing arbitrary keys under their startup
  // prefix without ever calling `getDDUploadUrl`.
  const doc = await DDDocument.findOne({ startup: s._id, key, status: "uploading" })
    .select("_id")
    .lean<{ _id: unknown }>();
  if (!doc) return new NextResponse("Unknown key", { status: 404 });

  const body = Buffer.from(await req.arrayBuffer());
  await localPut(key, body);
  return NextResponse.json({ ok: true });
}
