import { listProposals } from "@/server/actions/proposals";
import { ProposalsListShell } from "@/components/proposals/list-shell";
import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";

type SP = Record<string, string | string[] | undefined>;

function pickStr(sp: SP, key: string) {
  const v = sp[key];
  return Array.isArray(v) ? v[0] : v;
}

export default async function ProposalsListPage({
  searchParams,
}: {
  searchParams: Promise<SP>;
}) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  const sp = await searchParams;
  const scope =
    (pickStr(sp, "scope") as "mine" | "open" | "respond" | undefined) ??
    (session.user.role === "lawyer" || session.user.role === "ca" ? "respond" : "mine");
  const proposals = await listProposals({ scope });
  return (
    <ProposalsListShell
      proposals={proposals}
      scope={scope}
      role={session.user.role}
    />
  );
}
