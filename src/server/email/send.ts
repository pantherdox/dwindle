import "server-only";
import { Resend } from "resend";

let client: Resend | null | undefined;

function getResend(): Resend | null {
  if (client !== undefined) return client;
  const key = process.env.RESEND_API_KEY;
  if (!key) {
    client = null;
    return null;
  }
  client = new Resend(key);
  return client;
}

export function emailEnabled() {
  return getResend() !== null;
}

type SendArgs = {
  to: string;
  subject: string;
  html: string;
  text?: string;
  attachments?: { filename: string; content: Buffer | string }[];
};

export async function sendEmail(args: SendArgs) {
  const r = getResend();
  const from = process.env.RESEND_FROM ?? "Dwindle <no-reply@dwindle.app>";
  if (!r) {
    if (process.env.NODE_ENV !== "production") {
      console.log("[email:dev]", { from, ...args, attachments: args.attachments?.map((a) => a.filename) });
    }
    return { ok: false, reason: "no-key" as const };
  }
  try {
    await r.emails.send({ from, ...args });
    return { ok: true as const };
  } catch (err) {
    console.error("[email] send failed", err);
    return { ok: false as const, reason: "send-error" as const };
  }
}
