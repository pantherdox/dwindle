import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getConversations, getMessages } from "@/server/actions/messages";
import { MessagesShell } from "@/components/messages/messages-shell";

type SP = Record<string, string | string[] | undefined>;

export default async function MessagesPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const sp = await searchParams;
  const activeId = Array.isArray(sp.c) ? sp.c[0] : sp.c;

  const conversations = await getConversations();
  const initialActiveId = activeId ?? conversations[0]?.id ?? null;

  const initialMessages = initialActiveId
    ? await getMessages({ conversationId: initialActiveId, limit: 50 }).catch(() => null)
    : null;

  return (
    <MessagesShell
      meId={session.user.id}
      conversations={conversations}
      initialActiveId={initialActiveId}
      initialMessages={initialMessages}
    />
  );
}
