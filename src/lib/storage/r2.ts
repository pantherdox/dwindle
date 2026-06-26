import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import {
  S3Client,
  PutObjectCommand,
  GetObjectCommand,
  DeleteObjectCommand,
  HeadObjectCommand,
} from "@aws-sdk/client-s3";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";

// Cloudflare R2 + AWS S3 share the same S3 wire protocol, so a single client
// works for either. We pick R2 when the R2_* env vars are set, otherwise we
// fall back to standard S3 env vars, otherwise to a local-disk shim so the
// app still runs end-to-end in dev without cloud credentials.

const HAS_R2 =
  !!process.env.R2_ACCOUNT_ID &&
  !!process.env.R2_ACCESS_KEY_ID &&
  !!process.env.R2_SECRET_ACCESS_KEY &&
  !!process.env.R2_BUCKET;
const HAS_S3 =
  !!process.env.S3_REGION &&
  !!process.env.S3_BUCKET &&
  !!process.env.S3_ACCESS_KEY_ID &&
  !!process.env.S3_SECRET_ACCESS_KEY;

const BUCKET = HAS_R2
  ? (process.env.R2_BUCKET as string)
  : HAS_S3
  ? (process.env.S3_BUCKET as string)
  : "dwindle-dev";

// Public domain prefix when serving objects directly (rare — DD docs always
// proxy through the watermarking route).
const PUBLIC_DOMAIN = process.env.R2_PUBLIC_DOMAIN ?? process.env.S3_PUBLIC_DOMAIN ?? "";

let _client: S3Client | null | undefined;
function client(): S3Client | null {
  if (_client !== undefined) return _client;
  if (HAS_R2) {
    _client = new S3Client({
      region: "auto",
      endpoint: `https://${process.env.R2_ACCOUNT_ID}.r2.cloudflarestorage.com`,
      credentials: {
        accessKeyId: process.env.R2_ACCESS_KEY_ID as string,
        secretAccessKey: process.env.R2_SECRET_ACCESS_KEY as string,
      },
    });
  } else if (HAS_S3) {
    _client = new S3Client({
      region: process.env.S3_REGION as string,
      credentials: {
        accessKeyId: process.env.S3_ACCESS_KEY_ID as string,
        secretAccessKey: process.env.S3_SECRET_ACCESS_KEY as string,
      },
    });
  } else {
    _client = null;
  }
  return _client;
}

export function storageEnabled(): boolean {
  return client() !== null;
}

export function storageProvider(): "r2" | "s3" | "local" {
  if (HAS_R2) return "r2";
  if (HAS_S3) return "s3";
  return "local";
}

// ---- Local-disk fallback (development only) ----
//
// Files land under .dd-local/<key> and the "presigned" PUT is just a route on
// our own server. Lets the upload UX work without cloud credentials.

const LOCAL_ROOT = path.join(process.cwd(), ".dd-local");

async function ensureLocalDir(p: string) {
  await fs.mkdir(p, { recursive: true });
}

export async function localPut(key: string, body: Buffer | Uint8Array | string) {
  const full = path.join(LOCAL_ROOT, key);
  await ensureLocalDir(path.dirname(full));
  await fs.writeFile(full, body);
}

export async function localGet(key: string): Promise<Buffer> {
  const full = path.join(LOCAL_ROOT, key);
  return fs.readFile(full);
}

export async function localDelete(key: string) {
  const full = path.join(LOCAL_ROOT, key);
  await fs.rm(full, { force: true });
}

export async function localExists(key: string): Promise<boolean> {
  try {
    await fs.stat(path.join(LOCAL_ROOT, key));
    return true;
  } catch {
    return false;
  }
}

// ---- Public API ----

export type PresignedUpload = {
  url: string;
  key: string;
  method: "PUT";
  headers: Record<string, string>;
  expiresInSec: number;
};

export function buildKey(prefix: string, filename: string) {
  const safe = filename.replace(/[^a-zA-Z0-9._-]+/g, "_").slice(0, 200);
  const id = crypto.randomBytes(8).toString("hex");
  return `${prefix.replace(/\/+$/, "")}/${id}-${safe}`;
}

export async function getUploadUrl(opts: {
  key: string;
  contentType: string;
  contentLength?: number;
  expiresInSec?: number;
}): Promise<PresignedUpload> {
  const expires = opts.expiresInSec ?? 60 * 10;
  const c = client();
  if (!c) {
    // Local fallback: a same-origin URL the client PUTs into; we accept and
    // write to disk via /api/dd-room/local-upload.
    return {
      url: `/api/dd-room/local-upload?key=${encodeURIComponent(opts.key)}`,
      key: opts.key,
      method: "PUT",
      headers: { "Content-Type": opts.contentType },
      expiresInSec: expires,
    };
  }
  const cmd = new PutObjectCommand({
    Bucket: BUCKET,
    Key: opts.key,
    ContentType: opts.contentType,
    ContentLength: opts.contentLength,
  });
  const url = await getSignedUrl(c, cmd, { expiresIn: expires });
  return {
    url,
    key: opts.key,
    method: "PUT",
    headers: { "Content-Type": opts.contentType },
    expiresInSec: expires,
  };
}

export async function getDownloadUrl(key: string, expiresInSec = 300): Promise<string> {
  const c = client();
  if (!c) return `/api/dd-room/local-fetch?key=${encodeURIComponent(key)}`;
  const cmd = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  return getSignedUrl(c, cmd, { expiresIn: expiresInSec });
}

export async function fetchObject(key: string): Promise<{ body: Buffer; contentType?: string }> {
  const c = client();
  if (!c) {
    const body = await localGet(key);
    return { body };
  }
  const cmd = new GetObjectCommand({ Bucket: BUCKET, Key: key });
  const res = await c.send(cmd);
  if (!res.Body) throw new Error("EMPTY_BODY");
  // The SDK returns a Node Readable in Node runtimes; convert to Buffer.
  const chunks: Buffer[] = [];
  // @ts-expect-error — Body is AsyncIterable in node.
  for await (const ch of res.Body) chunks.push(Buffer.isBuffer(ch) ? ch : Buffer.from(ch));
  return { body: Buffer.concat(chunks), contentType: res.ContentType };
}

export async function deleteObject(key: string): Promise<void> {
  const c = client();
  if (!c) {
    await localDelete(key);
    return;
  }
  await c.send(new DeleteObjectCommand({ Bucket: BUCKET, Key: key }));
}

export async function objectExists(key: string): Promise<boolean> {
  const c = client();
  if (!c) return localExists(key);
  try {
    await c.send(new HeadObjectCommand({ Bucket: BUCKET, Key: key }));
    return true;
  } catch {
    return false;
  }
}

export async function putObject(opts: {
  key: string;
  body: Buffer | Uint8Array | string;
  contentType?: string;
}): Promise<void> {
  const c = client();
  if (!c) {
    await localPut(opts.key, opts.body);
    return;
  }
  await c.send(
    new PutObjectCommand({
      Bucket: BUCKET,
      Key: opts.key,
      Body: opts.body,
      ContentType: opts.contentType,
    })
  );
}

export function publicUrlFor(key: string): string | null {
  if (!PUBLIC_DOMAIN) return null;
  return `${PUBLIC_DOMAIN.replace(/\/+$/, "")}/${key}`;
}
