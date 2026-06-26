// Phase 5 — server-side validation for DD Room uploads.
//
// Acceptance: PDF/XLS/DOC/PNG/JPG ≤ 500MB. We accept the wider OOXML variants
// too because investors paste real spreadsheets/decks and we'd rather not
// reject them on a strict MIME match.

export const DD_MAX_BYTES = 500 * 1024 * 1024;

const ALLOWED: { mime: string; ext: string[] }[] = [
  { mime: "application/pdf", ext: ["pdf"] },
  { mime: "application/vnd.ms-excel", ext: ["xls"] },
  {
    mime: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    ext: ["xlsx"],
  },
  { mime: "application/msword", ext: ["doc"] },
  {
    mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    ext: ["docx"],
  },
  { mime: "application/vnd.ms-powerpoint", ext: ["ppt"] },
  {
    mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation",
    ext: ["pptx"],
  },
  { mime: "image/png", ext: ["png"] },
  { mime: "image/jpeg", ext: ["jpg", "jpeg"] },
];

export function validateUpload(opts: {
  filename: string;
  contentType: string;
  sizeBytes: number;
}): { ok: true } | { ok: false; reason: string } {
  if (!opts.filename || opts.filename.length > 240) {
    return { ok: false, reason: "INVALID_FILENAME" };
  }
  if (opts.sizeBytes <= 0) return { ok: false, reason: "EMPTY_FILE" };
  if (opts.sizeBytes > DD_MAX_BYTES) return { ok: false, reason: "FILE_TOO_LARGE" };

  const ext = opts.filename.split(".").pop()?.toLowerCase() ?? "";
  const ct = opts.contentType.toLowerCase().split(";")[0].trim();
  const match = ALLOWED.find((a) => a.mime === ct || a.ext.includes(ext));
  if (!match) return { ok: false, reason: "UNSUPPORTED_TYPE" };
  return { ok: true };
}

export function inferKindFromName(name: string): "pdf" | "xlsx" | "doc" | "image" | "other" {
  const ext = name.split(".").pop()?.toLowerCase() ?? "";
  if (ext === "pdf") return "pdf";
  if (ext === "xls" || ext === "xlsx") return "xlsx";
  if (ext === "doc" || ext === "docx" || ext === "ppt" || ext === "pptx") return "doc";
  if (["png", "jpg", "jpeg", "gif", "webp"].includes(ext)) return "image";
  return "other";
}
