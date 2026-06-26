import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { DDDocument } from "@/models/DDRoom";
import { localGet, storageProvider } from "@/lib/storage/r2";
import { loadAccessibleDocument } from "@/lib/dd-room/access";
import { toId } from "@/server/actions/_util";

// Dev-only counterpart to local-upload — serves raw objects from the on-disk
// shim. Only callable when storageProvider() === "local" and only for keys
// the caller can already see through DD Room ACL.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: NextRequest) {
  if (storageProvider() !== "local") return new NextResponse("Not Found", { status: 404 });
  const session = await auth();
  if (!session?.user?.id) return new NextResponse("Not Found", { status: 404 });
  const key = req.nextUrl.searchParams.get("key");
  if (!key) return new NextResponse("Not Found", { status: 404 });

  await connectDB();
  const doc = await DDDocument.findOne({ key, status: "active" }).lean<{
    _id: unknown;
    startup?: unknown;
  }>();
  if (!doc) return new NextResponse("Not Found", { status: 404 });

  const ok = await loadAccessibleDocument({
    documentId: toId(doc._id),
    userId: session.user.id,
  });
  if (!ok) return new NextResponse("Not Found", { status: 404 });

  const body = await localGet(key);
  return new NextResponse(new Uint8Array(body), {
    status: 200,
    headers: {
      "Content-Type": "application/octet-stream",
      "Cache-Control": "private, no-store",
    },
  });
}
