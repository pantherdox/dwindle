// Copy the pdfjs-dist worker into public/ so the browser can fetch it
// alongside the app at /pdf-worker/pdf.worker.min.mjs. Runs on `npm install`.
import { promises as fs } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const src = path.join(root, "node_modules", "pdfjs-dist", "build", "pdf.worker.min.mjs");
const dstDir = path.join(root, "public", "pdf-worker");
const dst = path.join(dstDir, "pdf.worker.min.mjs");

try {
  await fs.access(src);
} catch {
  // pdfjs-dist not installed (e.g. CI without dev deps) — silently skip.
  process.exit(0);
}

await fs.mkdir(dstDir, { recursive: true });
await fs.copyFile(src, dst);
console.log(`[pdf-worker] copied -> public/pdf-worker/pdf.worker.min.mjs`);
