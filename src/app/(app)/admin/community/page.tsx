import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { BoardModerator, ModerationLog } from "@/models/Community";
import { listQueue, listAutoRules } from "@/server/actions/threads";
import { CommunityAdminClient } from "@/components/admin/community-admin-client";
import type { Role } from "@/lib/types";
import type { BoardId } from "@/lib/boards";

const BOARDS: BoardId[] = ["fundraising", "legal", "finance", "growth", "product", "hiring"];

export default async function AdminCommunityPage({
  searchParams,
}: {
  searchParams: Promise<{ board?: string; tab?: string }>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const u = await User.findById(session.user.id).select("role").lean<{ role?: Role }>();
  if (u?.role !== "admin") redirect("/home");

  const sp = await searchParams;
  const board = BOARDS.includes(sp.board as BoardId) ? (sp.board as BoardId) : undefined;
  const tab = (["queue", "mods", "rules", "log"] as const).find((t) => t === sp.tab) ?? "queue";

  const queue = tab === "queue" ? await listQueue({ board }) : { threads: [], comments: [] };
  const rules = board && tab === "rules" ? await listAutoRules(board) : [];

  const modRows = await BoardModerator.find()
    .populate({ path: "user", select: "name email role" })
    .lean<{
      _id: unknown;
      board: string;
      user?: { _id?: unknown; name?: string; email?: string; role?: Role } | unknown;
    }[]>();
  const mods = modRows.map((r) => {
    const user = r.user && typeof r.user === "object" && "_id" in (r.user as object)
      ? (r.user as { _id: unknown; name?: string; email?: string; role?: Role })
      : null;
    return {
      board: r.board,
      user: user
        ? { id: String(user._id), name: user.name ?? "", email: user.email ?? "", role: user.role }
        : null,
    };
  });

  const logRows =
    tab === "log"
      ? await ModerationLog.find(board ? { board } : {})
          .sort({ createdAt: -1 })
          .limit(100)
          .populate({ path: "actor", select: "name" })
          .lean<{
            _id: unknown;
            board?: string;
            action: string;
            target?: { type?: string; id?: unknown };
            reason?: string;
            createdAt?: Date;
            actor?: { _id?: unknown; name?: string } | unknown;
          }[]>()
      : [];
  const log = logRows.map((r) => {
    const actor = r.actor && typeof r.actor === "object" && "_id" in (r.actor as object)
      ? (r.actor as { _id: unknown; name?: string })
      : null;
    return {
      id: String(r._id),
      board: r.board ?? "",
      action: r.action,
      targetType: r.target?.type ?? "",
      targetId: r.target?.id ? String(r.target.id) : "",
      reason: r.reason ?? "",
      actor: actor ? { id: String(actor._id), name: actor.name ?? "" } : null,
      createdAt: r.createdAt ? r.createdAt.toISOString() : "",
    };
  });

  return (
    <CommunityAdminClient
      board={board ?? null}
      tab={tab}
      queue={queue}
      rules={rules.map((r) => ({ ...r, createdAt: r.createdAt?.toISOString() }))}
      mods={mods}
      log={log}
    />
  );
}
