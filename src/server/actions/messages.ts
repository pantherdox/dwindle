"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { Conversation, Message } from "@/models/Conversation";
import { User } from "@/models/User";
import { requireAuth, timeAgo, toId } from "./_util";
import { publishToConversation, publishToUser } from "@/server/realtime/publish";
import { RT_EVENTS } from "@/server/realtime/events";
import { dispatchNotification } from "./notifications";

type ConversationLean = {
  _id: unknown;
  participants?: { _id?: unknown; name?: string; avatarUrl?: string; role?: string; verified?: boolean }[];
  isGroup?: boolean;
  title?: string;
  lastMessage?: string;
  lastMessageAt?: Date;
  requestPending?: boolean;
  requestFrom?: unknown;
  kind?: string;
  booking?: unknown;
};

export async function getConversations() {
  const ctx = await requireAuth();
  const rows = await Conversation.find({ participants: ctx.userId })
    .sort({ lastMessageAt: -1, updatedAt: -1 })
    .populate({ path: "participants", select: "name avatarUrl role verified" })
    .lean<ConversationLean[]>();

  return rows.map((c) => {
    const other = (c.participants ?? []).find((p) => toId(p._id) !== ctx.userId);
    return {
      id: toId(c._id),
      isGroup: !!c.isGroup,
      title: c.title,
      requestPending: !!c.requestPending,
      requestFrom: c.requestFrom ? toId(c.requestFrom) : null,
      lastMessage: c.lastMessage ?? "",
      time: c.lastMessageAt ? timeAgo(c.lastMessageAt) : "",
      // Phase 6.6: client surfaces this so booking threads display the
      // "private files" badge and a link back to the booking page.
      kind: (c.kind as "direct" | "booking") ?? "direct",
      bookingId: c.booking ? toId(c.booking) : null,
      participant: other
        ? {
            id: toId(other._id),
            name: other.name ?? "Member",
            avatarUrl: other.avatarUrl,
            verified: !!other.verified,
            role: other.role,
          }
        : null,
    };
  });
}

const GetMessages = z.object({
  conversationId: z.string().min(1),
  before: z.string().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export async function getMessages(input: z.infer<typeof GetMessages>) {
  const ctx = await requireAuth();
  const { conversationId, before, limit = 50 } = GetMessages.parse(input);
  const conv = await Conversation.findOne({ _id: conversationId, participants: ctx.userId }).lean<{
    _id: unknown;
    participants?: unknown[];
    requestPending?: boolean;
    requestFrom?: unknown;
  }>();
  if (!conv) throw new Error("FORBIDDEN");

  const query: Record<string, unknown> = { conversation: conversationId };
  if (before && mongoose.Types.ObjectId.isValid(before)) {
    query._id = { $lt: new mongoose.Types.ObjectId(before) };
  }

  const rows = await Message.find(query)
    .sort({ _id: -1 })
    .limit(limit)
    .populate({ path: "sender", select: "name avatarUrl" })
    .lean<{
      _id: unknown;
      sender?: { _id?: unknown; name?: string; avatarUrl?: string };
      content?: string;
      attachmentUrl?: string;
      attachmentName?: string;
      attachmentSize?: number;
      readBy?: unknown[];
      createdAt?: Date;
    }[]>();

  return {
    conversation: {
      id: toId(conv._id),
      requestPending: !!conv.requestPending,
      requestFrom: conv.requestFrom ? toId(conv.requestFrom) : null,
    },
    messages: rows.reverse().map((m) => ({
      id: toId(m._id),
      fromId: toId(m.sender?._id),
      fromName: m.sender?.name ?? "Member",
      content: m.content ?? "",
      attachment: m.attachmentUrl
        ? { name: m.attachmentName ?? "attachment", size: m.attachmentSize ?? 0, url: m.attachmentUrl }
        : undefined,
      time: m.createdAt ? timeAgo(m.createdAt) : "",
      read: (m.readBy ?? []).some((u) => toId(u) === ctx.userId),
    })),
  };
}

const SendMessage = z.object({
  conversationId: z.string().min(1),
  content: z.string().max(4000).optional(),
  attachment: z
    .object({
      url: z.string().url(),
      name: z.string().min(1),
      size: z.number().int().nonnegative(),
    })
    .optional(),
});

export async function sendMessage(input: z.infer<typeof SendMessage>) {
  const ctx = await requireAuth();
  const data = SendMessage.parse(input);
  if (!data.content && !data.attachment) throw new Error("EMPTY_MESSAGE");

  const conv = await Conversation.findOne({
    _id: data.conversationId,
    participants: ctx.userId,
  });
  if (!conv) throw new Error("FORBIDDEN");
  if (conv.requestPending && toId(conv.requestFrom) !== ctx.userId) {
    throw new Error("REQUEST_PENDING");
  }

  const m = await Message.create({
    conversation: conv._id,
    sender: ctx.userId,
    content: data.content,
    attachmentUrl: data.attachment?.url,
    attachmentName: data.attachment?.name,
    attachmentSize: data.attachment?.size,
    readBy: [ctx.userId],
  });

  conv.lastMessage = data.content || data.attachment?.name || "";
  conv.lastMessageAt = new Date();
  await conv.save();

  const sender = await User.findById(ctx.userId)
    .select("name avatarUrl")
    .lean<{ name?: string; avatarUrl?: string }>();
  const dto = {
    id: toId(m._id),
    conversationId: toId(conv._id),
    fromId: ctx.userId,
    fromName: sender?.name ?? "Member",
    content: data.content ?? "",
    attachment: data.attachment
      ? { name: data.attachment.name, size: data.attachment.size, url: data.attachment.url }
      : undefined,
    createdAt: m.createdAt,
  };

  await publishToConversation(toId(conv._id), RT_EVENTS.message, dto);

  const participants: string[] = ((conv.participants ?? []) as unknown[]).map((p) => toId(p));
  await Promise.all(
    participants
      .filter((p) => p && p !== ctx.userId)
      .map((otherId) =>
        dispatchNotification({
          userId: otherId,
          type: "message",
          payload: {
            title: `New message from ${sender?.name ?? "a connection"}`,
            body: (data.content ?? data.attachment?.name ?? "").slice(0, 140),
            url: `/messages?c=${toId(conv._id)}`,
            actorId: ctx.userId,
            meta: { conversationId: toId(conv._id) },
          },
          pushPayload: {
            title: sender?.name ?? "New message",
            body: (data.content ?? data.attachment?.name ?? "").slice(0, 140),
            url: `/messages?c=${toId(conv._id)}`,
            tag: `conv-${toId(conv._id)}`,
          },
        })
      )
  );

  revalidatePath("/messages");
  return { id: toId(m._id) };
}

const MarkRead = z.object({ conversationId: z.string().min(1), messageId: z.string().min(1) });

export async function markMessageRead(input: z.infer<typeof MarkRead>) {
  const ctx = await requireAuth();
  const { conversationId, messageId } = MarkRead.parse(input);
  if (
    !mongoose.Types.ObjectId.isValid(conversationId) ||
    !mongoose.Types.ObjectId.isValid(messageId)
  ) {
    throw new Error("INVALID_ID");
  }
  const conv = await Conversation.exists({ _id: conversationId, participants: ctx.userId });
  if (!conv) throw new Error("FORBIDDEN");
  await Message.updateOne(
    { _id: messageId, conversation: conversationId },
    { $addToSet: { readBy: ctx.userId } }
  );
  await publishToConversation(conversationId, RT_EVENTS.messageRead, {
    messageId,
    userId: ctx.userId,
  });
  return { ok: true };
}

export async function requestConnection(toUserId: string) {
  const ctx = await requireAuth();
  if (!mongoose.Types.ObjectId.isValid(toUserId)) throw new Error("INVALID_ID");
  if (toUserId === ctx.userId) throw new Error("SELF");

  const existing = await Conversation.findOne({
    isGroup: false,
    participants: { $all: [ctx.userId, toUserId], $size: 2 },
  });
  if (existing) return { id: toId(existing._id) };

  const c = await Conversation.create({
    participants: [ctx.userId, toUserId],
    requestPending: true,
    requestFrom: ctx.userId,
  });
  const me = await User.findById(ctx.userId).select("name").lean<{ name?: string }>();
  await dispatchNotification({
    userId: toUserId,
    type: "connectionRequest",
    payload: {
      title: `${me?.name ?? "Someone"} wants to connect`,
      body: "Accept to start a private conversation.",
      url: `/messages?c=${toId(c._id)}`,
      actorId: ctx.userId,
    },
  });
  revalidatePath("/messages");
  return { id: toId(c._id) };
}

export async function acceptRequest(conversationId: string) {
  const ctx = await requireAuth();
  const c = await Conversation.findOne({ _id: conversationId, participants: ctx.userId });
  if (!c) throw new Error("FORBIDDEN");
  if (toId(c.requestFrom) === ctx.userId) throw new Error("CANNOT_ACCEPT_OWN");
  c.requestPending = false;
  await c.save();

  const requesterId = toId(c.requestFrom);
  if (requesterId) {
    const me = await User.findById(ctx.userId).select("name").lean<{ name?: string }>();
    await publishToUser(requesterId, RT_EVENTS.connectionAccepted, {
      conversationId: toId(c._id),
      by: ctx.userId,
    });
    await dispatchNotification({
      userId: requesterId,
      type: "connectionAccepted",
      payload: {
        title: `${me?.name ?? "Your request"} was accepted`,
        body: "You can now exchange messages and documents.",
        url: `/messages?c=${toId(c._id)}`,
        actorId: ctx.userId,
      },
    });
  }

  revalidatePath("/messages");
  return { ok: true };
}

export async function declineRequest(conversationId: string) {
  const ctx = await requireAuth();
  const c = await Conversation.findOne({ _id: conversationId, participants: ctx.userId });
  if (!c) throw new Error("FORBIDDEN");
  await c.deleteOne();
  revalidatePath("/messages");
  return { ok: true };
}

export async function searchPeople(q: string) {
  await requireAuth();
  if (!q || q.length < 2) return [];
  const rows = await User.find({ name: { $regex: q, $options: "i" } })
    .limit(10)
    .select("name avatarUrl role")
    .lean<{ _id: unknown; name?: string; avatarUrl?: string; role?: string }[]>();
  return rows.map((u) => ({
    id: toId(u._id),
    name: u.name ?? "Member",
    avatarUrl: u.avatarUrl,
    role: u.role,
  }));
}
