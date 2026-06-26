import { revalidatePath } from "next/cache";
import { Proposal } from "@/models/Service";
import { connectDB } from "@/lib/db";

// Phase 6.4 — flip stale briefs from `open` to `expired` once their 7-day
// window has passed. List queries already hide expired briefs, but persisting
// the terminal status means analytics and the brief detail page show the
// truth instead of a misleading "open" badge.
export async function runProposalExpire() {
  await connectDB();
  const now = new Date();
  const res = await Proposal.updateMany(
    { status: "open", expiresAt: { $lte: now } },
    { $set: { status: "expired" } }
  );
  revalidatePath("/proposals");
  return { expired: res.modifiedCount ?? 0 };
}
