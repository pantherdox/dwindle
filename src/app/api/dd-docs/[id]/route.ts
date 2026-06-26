import { NextResponse, type NextRequest } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { DDViewLog } from "@/models/DDRoom";
import { loadAccessibleDocument } from "@/lib/dd-room/access";
import { fetchObject } from "@/lib/storage/r2";
import { watermarkPdf, makeViewerSidecar } from "@/lib/storage/watermark";
import { toId } from "@/server/actions/_util";

// Phase 5.4 + 5.5 — the single route handler that serves every DD document.
//
// `?mode=view` → inline disposition (used by the embedded PDF viewer).
// `?mode=download` (default) → attachment disposition.
//
// Every successful response stamps a row in DDViewLog. Auth/authorization is
// enforced *before* we touch storage — we 404 on failure (not 403) so missing
// vs. forbidden are indistinguishable to the caller.

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Lightweight access probe used by the investor viewer to detect mid-session
// revocation. Mirrors GET's auth check exactly but never touches storage and
// never writes to the audit log. 200 = still allowed, 404 = revoked or gone.
export async function HEAD(_req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await auth();
  if (!session?.user?.id) return new NextResponse(null, { status: 404 });
  await connectDB();
  const loaded = await loadAccessibleDocument({ documentId: id, userId: session.user.id });
  if (!loaded || !loaded.doc.key) return new NextResponse(null, { status: 404 });
  return new NextResponse(null, {
    status: 200,
    headers: { "Cache-Control": "private, no-store" },
  });
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await auth();
  if (!session?.user?.id) return new NextResponse("Not Found", { status: 404 });
  await connectDB();

  const loaded = await loadAccessibleDocument({ documentId: id, userId: session.user.id });
  if (!loaded || !loaded.doc.key) return new NextResponse("Not Found", { status: 404 });

  const me = await User.findById(session.user.id)
    .select("name email")
    .lean<{ name?: string; email?: string }>();

  const mode = req.nextUrl.searchParams.get("mode") === "view" ? "view" : "download";
  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0].trim() ??
    req.headers.get("x-real-ip") ??
    req.headers.get("cf-connecting-ip") ??
    "";
  const ua = req.headers.get("user-agent") ?? "";

  const obj = await fetchObject(loaded.doc.key);
  const isPdf =
    (loaded.doc.fileType ?? "").toLowerCase().includes("pdf") ||
    (loaded.doc.name ?? "").toLowerCase().endsWith(".pdf");

  const info = {
    name: me?.name ?? "Viewer",
    email: me?.email ?? "",
    timestamp: new Date(),
  };

  let bytes: Uint8Array;
  let contentType: string;
  let filename = loaded.doc.name ?? "document";

  if (isPdf) {
    bytes = await watermarkPdf(obj.body, info);
    contentType = "application/pdf";
    if (!filename.toLowerCase().endsWith(".pdf")) filename = `${filename}.pdf`;
  } else if (mode === "download") {
    // Non-PDF: hand over the original bytes plus a sidecar receipt header
    // pointing at the inline view route. Could also build a zip; the simpler
    // path keeps the file uncorrupted for office apps.
    bytes = obj.body;
    contentType = obj.contentType ?? loaded.doc.fileType ?? "application/octet-stream";
  } else {
    // For non-PDFs in view mode, surface a sidecar receipt PDF so the embedded
    // viewer still has something to render alongside an external open link.
    bytes = await makeViewerSidecar(info, loaded.doc.name ?? "document");
    contentType = "application/pdf";
    filename = `receipt-${filename}.pdf`;
  }

  await DDViewLog.create({
    startup: loaded.doc.startup,
    document: toId(loaded.doc._id),
    user: session.user.id,
    kind: mode === "view" ? "view" : "download",
    ipAddress: ip,
    userAgent: ua,
  });

  const disposition = `${mode === "view" ? "inline" : "attachment"}; filename="${filename.replace(
    /["\\]/g,
    "_"
  )}"`;
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": contentType,
      "Content-Disposition": disposition,
      "Content-Length": String(bytes.byteLength),
      // Prevent downstream proxies/CDNs from sharing a watermarked PDF
      // intended for one investor with another.
      "Cache-Control": "private, no-store, max-age=0",
      "X-Content-Type-Options": "nosniff",
      // Discourage embedding in third-party pages.
      "Referrer-Policy": "no-referrer",
    },
  });
}
