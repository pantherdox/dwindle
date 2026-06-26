import Link from "next/link";
import { redirect } from "next/navigation";
import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";
import type { Role } from "@/lib/types";

const NAV = [
  { href: "/admin/verification", label: "Verification queue" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/moderation", label: "AI flags" },
  { href: "/admin/community", label: "Community mod" },
  { href: "/admin/disputes", label: "Disputes" },
  { href: "/admin/appeals", label: "Review appeals" },
  { href: "/admin/coupons", label: "Coupons" },
  { href: "/admin/editorial", label: "Editorial" },
  { href: "/admin/news", label: "News & funding" },
  { href: "/admin/audit", label: "Audit log" },
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");
  await connectDB();
  const u = await User.findById(session.user.id).lean<{ role?: Role }>();
  if (u?.role !== "admin") redirect("/home");

  return (
    <div className="px-6 py-6 max-w-6xl mx-auto">
      <div className="flex items-center justify-between mb-6">
        <h1 className="text-2xl font-display">Admin</h1>
        <span className="text-xs font-mono uppercase text-text-dim">
          internal • restricted
        </span>
      </div>
      <nav className="flex flex-wrap gap-2 border-b border-border mb-6">
        {NAV.map((n) => (
          <Link
            key={n.href}
            href={n.href}
            className="px-3 py-2 text-sm text-text-muted hover:text-text border-b-2 border-transparent hover:border-primary -mb-px"
          >
            {n.label}
          </Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
