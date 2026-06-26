import "server-only";
import Pusher from "pusher";

// Lazily-constructed Pusher client. When env vars are missing, every publish
// becomes a no-op so the app still runs without a Pusher account.
let client: Pusher | null | undefined;

function getClient(): Pusher | null {
  if (client !== undefined) return client;
  const appId = process.env.PUSHER_APP_ID;
  const key = process.env.PUSHER_KEY;
  const secret = process.env.PUSHER_SECRET;
  const cluster = process.env.PUSHER_CLUSTER;
  if (!appId || !key || !secret || !cluster) {
    client = null;
    return null;
  }
  client = new Pusher({ appId, key, secret, cluster, useTLS: true });
  return client;
}

// Pusher channel name rules: a-z A-Z 0-9 _ - = @ , . ;
function safeChannel(name: string) {
  return name.replace(/[^a-zA-Z0-9_\-=@,.;]/g, "_");
}

type Payload = Record<string, unknown> | unknown[] | string | number | boolean | null;

async function trigger(channel: string, event: string, payload: Payload) {
  const c = getClient();
  if (!c) return;
  try {
    await c.trigger(safeChannel(channel), event, payload);
  } catch (err) {
    console.error("[realtime] trigger failed", { channel, event, err });
  }
}

export async function publishToUser(userId: string, event: string, payload: Payload) {
  if (!userId) return;
  await trigger(`private-user-${userId}`, event, payload);
}

export async function publishToConversation(
  conversationId: string,
  event: string,
  payload: Payload
) {
  if (!conversationId) return;
  await trigger(`private-conversation-${conversationId}`, event, payload);
}

export async function publishToThread(threadId: string, event: string, payload: Payload) {
  if (!threadId) return;
  await trigger(`presence-thread-${threadId}`, event, payload);
}

export async function publishPublic(channel: string, event: string, payload: Payload) {
  await trigger(channel, event, payload);
}

export function realtimeEnabled(): boolean {
  return getClient() !== null;
}

// Server-side authenticate a Pusher private/presence channel.
export function authChannel(socketId: string, channel: string, userInfo?: { id: string; name?: string; avatarUrl?: string }) {
  const c = getClient();
  if (!c) return null;
  if (channel.startsWith("presence-") && userInfo) {
    return c.authorizeChannel(socketId, channel, {
      user_id: userInfo.id,
      user_info: { name: userInfo.name ?? "Member", avatarUrl: userInfo.avatarUrl ?? null },
    });
  }
  return c.authorizeChannel(socketId, channel);
}
