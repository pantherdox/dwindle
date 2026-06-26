import "server-only";
import { PDFDocument, StandardFonts, degrees, rgb } from "pdf-lib";

// Burn a diagonal "Viewed by …" watermark across every page of a PDF. The
// watermark is rasterised into the PDF stream — copying it out is exactly as
// hard as removing any other text layer, i.e. discouragement rather than DRM.

export type WatermarkInfo = {
  name: string;
  email: string;
  timestamp: Date;
};

export async function watermarkPdf(pdfBytes: Uint8Array, info: WatermarkInfo): Promise<Uint8Array> {
  const doc = await PDFDocument.load(pdfBytes, {
    ignoreEncryption: true,
    // Some viewers produce PDFs whose object stream offsets are subtly off;
    // pdf-lib's strict parser rejects them. Be lenient.
    throwOnInvalidObject: false,
  });
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const ts = info.timestamp
    .toISOString()
    .replace("T", " ")
    .replace(/\.\d{3}Z$/, " UTC");
  const text = `Viewed by ${info.name} · ${info.email} · ${ts}`;

  const pages = doc.getPages();
  for (const p of pages) {
    const { width, height } = p.getSize();
    const fontSize = Math.max(14, Math.min(width, height) / 28);
    const textWidth = font.widthOfTextAtSize(text, fontSize);

    // Diagonal stripe across the page centre.
    p.drawText(text, {
      x: width / 2 - textWidth / 2,
      y: height / 2,
      size: fontSize,
      font,
      color: rgb(0.55, 0.18, 0.85),
      opacity: 0.18,
      rotate: degrees(-30),
    });

    // Footer line for auditors copy-pasting the trace.
    const footer = `confidential — ${info.email} — ${ts}`;
    const footSize = Math.max(8, fontSize / 2);
    const footWidth = font.widthOfTextAtSize(footer, footSize);
    p.drawText(footer, {
      x: width / 2 - footWidth / 2,
      y: 12,
      size: footSize,
      font,
      color: rgb(0.3, 0.3, 0.3),
      opacity: 0.55,
    });
  }
  return doc.save();
}

// For non-PDF attachments we ship a sidecar "viewer log" PDF that names who
// downloaded the bundle and when. The acceptance test requires PDFs to be
// watermarked; for everything else we leave the bytes alone but accompany the
// download with this trace so the founder can still tell "X opened this".
export async function makeViewerSidecar(info: WatermarkInfo, fileName: string): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const page = doc.addPage([595, 842]);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const ts = info.timestamp.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
  page.drawText("Dwindle DD Room — Download Receipt", {
    x: 40,
    y: 780,
    size: 20,
    font: bold,
    color: rgb(0.55, 0.18, 0.85),
  });
  const lines = [
    ["File", fileName],
    ["Viewer", info.name],
    ["Email", info.email],
    ["Timestamp (UTC)", ts],
    ["Notice", "This download is confidential and traceable to the viewer above."],
  ];
  let y = 720;
  for (const [k, v] of lines) {
    page.drawText(`${k}`, { x: 40, y, size: 12, font: bold, color: rgb(0.2, 0.2, 0.2) });
    page.drawText(`${v}`, { x: 160, y, size: 12, font, color: rgb(0.1, 0.1, 0.1) });
    y -= 22;
  }
  return doc.save();
}

// Render a signed-NDA confirmation PDF (used by Phase 5.2). Embeds parties +
// timestamp so the founder + investor each have an auditable artifact.
export async function renderSignedNda(opts: {
  startupName: string;
  founderName: string;
  founderEmail: string;
  investorName: string;
  investorEmail: string;
  signedAt: Date;
  ipAddress?: string;
  body: string;
}): Promise<Uint8Array> {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);

  // Cover page with parties + signature block.
  const cover = doc.addPage([595, 842]);
  cover.drawText("Mutual Non-Disclosure Agreement", {
    x: 40,
    y: 780,
    size: 22,
    font: bold,
    color: rgb(0.55, 0.18, 0.85),
  });
  cover.drawText(`Between ${opts.startupName} ("Disclosing Party")`, {
    x: 40,
    y: 740,
    size: 12,
    font: bold,
  });
  cover.drawText(`and ${opts.investorName} ("Receiving Party")`, {
    x: 40,
    y: 720,
    size: 12,
    font: bold,
  });
  const ts = opts.signedAt.toISOString().replace("T", " ").replace(/\.\d{3}Z$/, " UTC");
  const lines = [
    ["Signed at (UTC)", ts],
    ["Founder", `${opts.founderName} <${opts.founderEmail}>`],
    ["Investor", `${opts.investorName} <${opts.investorEmail}>`],
    ["IP address", opts.ipAddress ?? "—"],
  ];
  let y = 680;
  for (const [k, v] of lines) {
    cover.drawText(k, { x: 40, y, size: 11, font: bold, color: rgb(0.25, 0.25, 0.25) });
    cover.drawText(v, { x: 180, y, size: 11, font });
    y -= 18;
  }

  // Body page(s) — naive word wrap for the supplied NDA text.
  const bodyLines = wrap(opts.body || defaultNdaBody(opts.startupName), 90);
  let pg = doc.addPage([595, 842]);
  let yy = 800;
  for (const ln of bodyLines) {
    if (yy < 60) {
      pg = doc.addPage([595, 842]);
      yy = 800;
    }
    pg.drawText(ln, { x: 40, y: yy, size: 10, font, color: rgb(0.1, 0.1, 0.1) });
    yy -= 14;
  }

  return doc.save();
}

function wrap(text: string, width: number): string[] {
  const out: string[] = [];
  for (const para of text.split(/\n+/)) {
    if (!para.trim()) {
      out.push("");
      continue;
    }
    const words = para.split(/\s+/);
    let line = "";
    for (const w of words) {
      if ((line + " " + w).trim().length > width) {
        out.push(line);
        line = w;
      } else {
        line = line ? `${line} ${w}` : w;
      }
    }
    if (line) out.push(line);
    out.push("");
  }
  return out;
}

function defaultNdaBody(startupName: string): string {
  return [
    `The Receiving Party agrees to keep confidential all non-public information disclosed by ${startupName} ("Confidential Information"), including but not limited to financial statements, product roadmaps, customer lists, and pitch materials.`,
    "",
    `The Receiving Party shall (a) use Confidential Information solely to evaluate a potential investment, (b) protect it with the same care it uses for its own confidential information (and no less than a reasonable standard of care), and (c) not disclose it to any third party without prior written consent.`,
    "",
    "This agreement does not transfer any rights, title, or interest in the Confidential Information. The obligations herein survive for two (2) years from the date of disclosure.",
    "",
    "By signing electronically, the Receiving Party affirms its identity and acknowledges these terms.",
  ].join("\n");
}
