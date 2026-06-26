import { redirect } from "next/navigation";
import { AppShell } from "@/components/layout/app-shell";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import { ROLE_LABEL, type Role } from "@/lib/types";
import { listNotifications } from "@/server/actions/notifications";

type SessionUser = {
  _id: unknown;
  name?: string;
  role?: Role;
  avatarUrl?: string;
  verified?: boolean;
  verification?: { status?: "none" | "pending" | "verified" | "rejected" };
  founder?: { headline?: string };
  investor?: { firm?: string; title?: string };
  consultant?: { specialization?: string[] };
  interestSectors?: string[];
};

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  await connectDB();
  const dbUser = await User.findById(session.user.id).lean<SessionUser>();
  if (!dbUser || !dbUser.role) redirect("/onboarding");
  // Phase 10.7 — first-login interest seed. Skip for admins (no
  // personalisation surface) and trust the empty-array sentinel set by the
  // "Skip" button to break the loop.
  if (dbUser.role !== "admin" && (dbUser.interestSectors ?? []).length === 0) {
    redirect("/onboarding/interests");
  }

  const subtitle =
    dbUser.founder?.headline ||
    [dbUser.investor?.title, dbUser.investor?.firm].filter(Boolean).join(" @ ") ||
    dbUser.consultant?.specialization?.[0] ||
    ROLE_LABEL[dbUser.role];

  const notifications = await listNotifications({ limit: 20 }).catch(() => ({
    unread: 0,
    items: [],
    hasMore: false,
    nextCursor: null,
  }));

  // 4.9: badge logic reads from verification.status === 'verified' as the
  // authoritative source, falling back to the legacy `verified` boolean.
  const verified =
    dbUser.verification?.status === "verified" || !!dbUser.verified;

  return (
    <AppShell
      user={{
        id: session.user.id,
        name: dbUser.name ?? "User",
        role: dbUser.role,
        avatarUrl: dbUser.avatarUrl,
        verified,
        subtitle,
      }}
      notifications={notifications}
    >
      {children}
    </AppShell>
  );
}
