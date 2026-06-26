import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { BoardModerator } from "@/models/Community";
import { listThreads, getBoardCounts } from "@/server/actions/threads";
import { CommunityShell } from "@/components/community/community-shell";
import type { BoardId } from "@/lib/boards";
import type { Role } from "@/lib/types";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, k: string) {
  const v = sp[k];
  return Array.isArray(v) ? v[0] : v;
}

const VALID_BOARDS: BoardId[] = ["fundraising", "legal", "finance", "growth", "product", "hiring"];
const VALID_SORTS = ["hot", "new", "top"] as const;
const VALID_ROLES = ["founder", "investor", "lawyer", "ca"] as const;

export default async function CommunityPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const sp = await searchParams;
  const rawBoard = pickStr(sp, "board");
  const board = VALID_BOARDS.includes(rawBoard as BoardId) ? (rawBoard as BoardId) : undefined;
  const rawSort = pickStr(sp, "sort") as (typeof VALID_SORTS)[number] | undefined;
  const sort = VALID_SORTS.includes(rawSort as (typeof VALID_SORTS)[number]) ? rawSort : "hot";
  const verifiedOnly = pickStr(sp, "verified") === "1";
  const hasAcceptedAnswer = pickStr(sp, "answered") === "1";
  const rawRole = pickStr(sp, "role") as (typeof VALID_ROLES)[number] | "all" | undefined;
  const authorRole = (VALID_ROLES as readonly string[]).includes(rawRole ?? "")
    ? (rawRole as (typeof VALID_ROLES)[number])
    : "all";
  const q = (pickStr(sp, "q") ?? "").trim();

  await connectDB();
  const u = await User.findById(session.user.id)
    .select("role")
    .lean<{ role?: Role }>();
  const isAdmin = u?.role === "admin";
  const modRows = await BoardModerator.find({ user: session.user.id })
    .select("board")
    .lean<{ board: string }[]>();
  const boardMod = modRows
    .map((r) => r.board)
    .filter((b): b is BoardId => VALID_BOARDS.includes(b as BoardId));

  const [threads, counts] = await Promise.all([
    listThreads({
      board,
      sort,
      limit: 25,
      verifiedOnly,
      hasAcceptedAnswer,
      authorRole: authorRole === "all" ? undefined : authorRole,
      q: q || undefined,
    }),
    getBoardCounts(),
  ]);

  return (
    <CommunityShell
      initialThreads={threads}
      counts={counts}
      board={board ?? null}
      sort={sort ?? "hot"}
      verifiedOnly={verifiedOnly}
      authorRole={authorRole}
      hasAcceptedAnswer={hasAcceptedAnswer}
      q={q}
      currentUserId={session.user.id}
      isAdmin={isAdmin}
      boardMod={boardMod}
    />
  );
}
