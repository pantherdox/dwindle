import "server-only";
import webpush from "web-push";
import { PushSubscription } from "@/models/Notification";

let configured: boolean | undefined;

function ensureConfigured(): boolean {
  if (configured !== undefined) return configured;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT ?? "mailto:no-reply@dwindle.app";
  if (!pub || !priv) {
    configured = false;
    return false;
  }
  webpush.setVapidDetails(subject, pub, priv);
  configured = true;
  return true;
}

export function pushEnabled() {
  return ensureConfigured();
}

export type PushPayload = {
  title: string;
  body: string;
  url?: string;
  icon?: string;
  tag?: string;
};

export async function sendPushToUser(userId: string, payload: PushPayload) {
  if (!ensureConfigured()) {
    if (process.env.NODE_ENV !== "production") {
      console.log("[push:dev]", { userId, payload });
    }
    return { ok: false as const, reason: "no-vapid" as const };
  }
  const subs = await PushSubscription.find({ user: userId }).lean<
    { _id: unknown; endpoint: string; keys?: { p256dh?: string; auth?: string } }[]
  >();
  const body = JSON.stringify(payload);
  const results = await Promise.allSettled(
    subs.map((s) =>
      webpush.sendNotification(
        { endpoint: s.endpoint, keys: { p256dh: s.keys?.p256dh ?? "", auth: s.keys?.auth ?? "" } },
        body
      )
    )
  );
  // Clean up expired/invalid subscriptions
  const toDelete: string[] = [];
  results.forEach((r, i) => {
    if (
      r.status === "rejected" &&
      typeof r.reason === "object" &&
      r.reason &&
      "statusCode" in r.reason
    ) {
      const code = (r.reason as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410) toDelete.push(subs[i].endpoint);
    }
  });
  if (toDelete.length) {
    await PushSubscription.deleteMany({ endpoint: { $in: toDelete } });
  }
  return { ok: true as const, sent: results.filter((r) => r.status === "fulfilled").length };
}
