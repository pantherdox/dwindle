"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Notification, NotificationPref, PushSubscription } from "@/models/Notification";
import { User } from "@/models/User";
import { requireAuth, timeAgo, toId } from "./_util";
import { publishToUser } from "@/server/realtime/publish";
import { RT_EVENTS } from "@/server/realtime/events";
import { sendEmail } from "@/server/email/send";
import { sendPushToUser, type PushPayload } from "@/server/push/send";

export type NotificationType =
  | "message"
  | "connectionRequest"
  | "connectionAccepted"
  | "interest"
  | "milestoneVerified"
  | "ndaRequest"
  | "bookingRequested"
  | "bookingAccepted"
  | "bookingCancelled"
  | "bookingDelivered"
  | "bookingCompleted"
  | "bookingDisputed"
  | "bookingDisputeResolved"
  | "proposalReply"
  | "proposalAwarded"
  | "reviewReceived"
  | "invoiceIssued";

type NotificationPayload = {
  title: string;
  body?: string;
  url?: string;
  actorId?: string;
  meta?: Record<string, unknown>;
};

type ChannelKey =
  | "message"
  | "connectionRequest"
  | "interest"
  | "milestoneVerified"
  | "ndaRequest"
  | "booking"
  | "proposal";

const channelKey: Record<NotificationType, ChannelKey> = {
  message: "message",
  connectionRequest: "connectionRequest",
  connectionAccepted: "connectionRequest",
  interest: "interest",
  milestoneVerified: "milestoneVerified",
  ndaRequest: "ndaRequest",
  bookingRequested: "booking",
  bookingAccepted: "booking",
  bookingCancelled: "booking",
  bookingDelivered: "booking",
  bookingCompleted: "booking",
  bookingDisputed: "booking",
  bookingDisputeResolved: "booking",
  proposalReply: "proposal",
  proposalAwarded: "proposal",
  reviewReceived: "booking",
  invoiceIssued: "booking",
};

async function getPref(userId: string) {
  let pref = await NotificationPref.findOne({ user: userId }).lean<{
    inApp?: Record<string, boolean>;
    email?: Record<string, boolean>;
    digest?: string;
    push?: Record<string, boolean>;
  }>();
  if (!pref) {
    const created = await NotificationPref.create({ user: userId });
    pref = created.toObject();
  }
  return pref!;
}

// Core fanout: persists, publishes realtime, sends email and push as preferences allow.
export async function dispatchNotification(opts: {
  userId: string;
  type: NotificationType;
  payload: NotificationPayload;
  emailHtml?: string;
  pushPayload?: PushPayload;
}) {
  const { userId, type, payload, emailHtml, pushPayload } = opts;
  if (!mongoose.Types.ObjectId.isValid(userId)) return;
  const key = channelKey[type];
  const pref = await getPref(userId);
  const inAppOn = pref.inApp?.[key] !== false;
  const emailOn = pref.email?.[key] !== false && pref.digest === "instant";
  const pushOn =
    (pref.push?.[key as keyof NonNullable<typeof pref.push>] ?? true) !== false;

  if (inAppOn) {
    const n = await Notification.create({ user: userId, type, payload });
    await publishToUser(userId, RT_EVENTS.notification, {
      id: toId(n._id),
      type,
      payload,
      createdAt: n.createdAt,
    });
  }

  if (emailOn) {
    try {
      const u = await User.findById(userId).select("email name").lean<{ email?: string; name?: string }>();
      if (u?.email) {
        const subject = payload.title;
        const html =
          emailHtml ??
          `<div style="font-family:Inter,sans-serif">
            <h2 style="margin:0 0 8px">${escapeHtml(payload.title)}</h2>
            ${payload.body ? `<p style="margin:0 0 12px;color:#444">${escapeHtml(payload.body)}</p>` : ""}
            ${payload.url ? `<p><a href="${payload.url}">Open in Dwindle</a></p>` : ""}
          </div>`;
        await sendEmail({ to: u.email, subject, html });
      }
    } catch (err) {
      console.error("[notify] email failed", err);
    }
  }

  if (pushOn && pushPayload) {
    try {
      await sendPushToUser(userId, pushPayload);
    } catch (err) {
      console.error("[notify] push failed", err);
    }
  }
}

function escapeHtml(s: string) {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}

// === Server actions invoked from the client ===

const ListNotifications = z.object({
  limit: z.number().int().min(1).max(50).optional(),
  before: z.string().optional(),
});

export async function listNotifications(input?: z.infer<typeof ListNotifications> | number) {
  const ctx = await requireAuth();
  const parsed =
    typeof input === "number" ? { limit: input } : ListNotifications.parse(input ?? {});
  const cap = Math.min(Math.max(parsed.limit ?? 20, 1), 50);
  const query: Record<string, unknown> = { user: ctx.userId };
  if (parsed.before && mongoose.Types.ObjectId.isValid(parsed.before)) {
    query._id = { $lt: new mongoose.Types.ObjectId(parsed.before) };
  }
  const rows = await Notification.find(query)
    .sort({ _id: -1 })
    .limit(cap + 1)
    .lean<{ _id: unknown; type?: string; payload?: NotificationPayload; readAt?: Date; createdAt?: Date }[]>();
  const hasMore = rows.length > cap;
  const page = hasMore ? rows.slice(0, cap) : rows;
  const unread = parsed.before
    ? 0
    : await Notification.countDocuments({ user: ctx.userId, readAt: { $exists: false } });
  return {
    unread,
    hasMore,
    nextCursor: hasMore ? toId(page[page.length - 1]._id) : null,
    items: page.map((n) => ({
      id: toId(n._id),
      type: n.type ?? "message",
      title: n.payload?.title ?? "",
      body: n.payload?.body ?? "",
      url: n.payload?.url,
      read: !!n.readAt,
      time: n.createdAt ? timeAgo(n.createdAt) : "",
    })),
  };
}

export async function getUnreadCount() {
  const ctx = await requireAuth();
  return Notification.countDocuments({ user: ctx.userId, readAt: { $exists: false } });
}

const MarkRead = z.object({ id: z.string().min(1).optional(), all: z.boolean().optional() });

export async function markNotificationsRead(input: z.infer<typeof MarkRead>) {
  const ctx = await requireAuth();
  const data = MarkRead.parse(input);
  if (data.all) {
    await Notification.updateMany(
      { user: ctx.userId, readAt: { $exists: false } },
      { $set: { readAt: new Date() } }
    );
  } else if (data.id) {
    await Notification.updateOne(
      { _id: data.id, user: ctx.userId },
      { $set: { readAt: new Date() } }
    );
  }
  await publishToUser(ctx.userId, RT_EVENTS.notificationRead, { id: data.id ?? null, all: !!data.all });
  return { ok: true };
}

// === Preferences ===

const PrefBlock = z.object({
  message: z.boolean().optional(),
  connectionRequest: z.boolean().optional(),
  interest: z.boolean().optional(),
  milestoneVerified: z.boolean().optional(),
  ndaRequest: z.boolean().optional(),
});

const UpdatePrefs = z.object({
  inApp: PrefBlock.optional(),
  email: PrefBlock.optional(),
  push: z
    .object({ message: z.boolean().optional(), interest: z.boolean().optional() })
    .optional(),
  digest: z.enum(["instant", "daily", "weekly", "off"]).optional(),
});

export async function getPreferences() {
  const ctx = await requireAuth();
  const p = await getPref(ctx.userId);
  return {
    inApp: p.inApp ?? {},
    email: p.email ?? {},
    push: p.push ?? {},
    digest: (p.digest as "instant" | "daily" | "weekly" | "off") ?? "instant",
  };
}

export async function updatePreferences(input: z.infer<typeof UpdatePrefs>) {
  const ctx = await requireAuth();
  const data = UpdatePrefs.parse(input);
  const update: Record<string, unknown> = {};
  if (data.inApp) for (const [k, v] of Object.entries(data.inApp)) update[`inApp.${k}`] = v;
  if (data.email) for (const [k, v] of Object.entries(data.email)) update[`email.${k}`] = v;
  if (data.push) for (const [k, v] of Object.entries(data.push)) update[`push.${k}`] = v;
  if (data.digest) update.digest = data.digest;
  await NotificationPref.updateOne({ user: ctx.userId }, { $set: update }, { upsert: true });
  revalidatePath("/settings/notifications");
  return { ok: true };
}

// === Push subscription management ===

const SubBody = z.object({
  endpoint: z.string().url(),
  keys: z.object({ p256dh: z.string(), auth: z.string() }),
  userAgent: z.string().optional(),
});

export async function savePushSubscription(input: z.infer<typeof SubBody>) {
  const ctx = await requireAuth();
  const data = SubBody.parse(input);
  await PushSubscription.updateOne(
    { endpoint: data.endpoint },
    { $set: { user: ctx.userId, endpoint: data.endpoint, keys: data.keys, userAgent: data.userAgent } },
    { upsert: true }
  );
  return { ok: true };
}

export async function deletePushSubscription(endpoint: string) {
  const ctx = await requireAuth();
  await PushSubscription.deleteOne({ user: ctx.userId, endpoint });
  return { ok: true };
}

export async function getVapidPublicKey() {
  return process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY ?? process.env.VAPID_PUBLIC_KEY ?? null;
}
