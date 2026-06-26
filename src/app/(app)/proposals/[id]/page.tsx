import { notFound } from "next/navigation";
import { getProposal } from "@/server/actions/proposals";
import { ProposalDetailShell } from "@/components/proposals/detail-shell";
import { auth } from "@/lib/auth";

export default async function ProposalDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const proposal = await getProposal(id);
  if (!proposal) notFound();
  const session = await auth();
  return (
    <ProposalDetailShell
      proposal={proposal}
      meId={session?.user?.id ?? ""}
      role={session?.user?.role}
    />
  );
}
