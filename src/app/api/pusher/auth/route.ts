import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { Conversation } from "@/models/Conversation";
import { authChannel, realtimeEnabled } from "@/server/realtime/publish";

// Pusher pings this endpoint to authorize private-* and presence-* channels.
// We enforce: a user can only subscribe to their own private-user-<id>,
// private-conversation-<id> they participate in, and any presence-thread-<id>.
export async function POST(req: Request) {
  if (!realtimeEnabled()) {
    return NextResponse.json({ error: "Realtime disabled" }, { status: 503 });
  }
  const session = await auth();
  if (!session?.user?.id) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const userId = session.user.id;

  const form = await req.formData();
  const socketId = String(form.get("socket_id") ?? "");
  const channel = String(form.get("channel_name") ?? "");
  if (!socketId || !channel) {
    return NextResponse.json({ error: "Bad request" }, { status: 400 });
  }

  if (channel === `private-user-${userId}`) {
    const a = authChannel(socketId, channel);
    return a ? NextResponse.json(a) : NextResponse.json({ error: "no auth" }, { status: 500 });
  }

  if (channel.startsWith("private-conversation-")) {
    const convId = channel.slice("private-conversation-".length);
    await connectDB();
    const ok = await Conversation.exists({ _id: convId, participants: userId });
    if (!ok) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    const a = authChannel(socketId, channel);
    return a ? NextResponse.json(a) : NextResponse.json({ error: "no auth" }, { status: 500 });
  }

  if (channel.startsWith("presence-thread-")) {
    const a = authChannel(socketId, channel, {
      id: userId,
      name: session.user.name ?? "Member",
      avatarUrl: session.user.image ?? undefined,
    });
    return a ? NextResponse.json(a) : NextResponse.json({ error: "no auth" }, { status: 500 });
  }

  if (channel === "presence-online") {
    // Shared presence channel — every signed-in user joins it so each client
    // can read which user IDs are currently online.
    const a = authChannel(socketId, channel, {
      id: userId,
      name: session.user.name ?? "Member",
      avatarUrl: session.user.image ?? undefined,
    });
    return a ? NextResponse.json(a) : NextResponse.json({ error: "no auth" }, { status: 500 });
  }

  return NextResponse.json({ error: "Channel not allowed" }, { status: 403 });
}
