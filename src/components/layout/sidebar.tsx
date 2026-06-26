"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Home,
  Compass,
  Briefcase,
  Mail,
  ShieldCheck,
  Newspaper,
  Users,
  Plus,
  HelpCircle,
  Lock,
  Rocket,
  Store,
  CalendarCheck,
  Sparkles,
} from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { Avatar } from "@/components/ui/avatar";
import { VerifiedBadge } from "@/components/ui/verified";
import { cn } from "@/lib/cn";
import type { Role } from "@/lib/types";
import { ROLE_LABEL } from "@/lib/types";

const NAV = [
  { href: "/home", label: "Home", icon: Home },
  { href: "/explore", label: "Explore", icon: Compass },
  { href: "/my-startup", label: "My Startup", icon: Briefcase, roles: ["founder"] as Role[] },
  { href: "/deals", label: "Deal Flow", icon: Briefcase, roles: ["investor"] as Role[] },
  { href: "/services/manage", label: "My Services", icon: Store, roles: ["lawyer", "ca"] as Role[] },
  { href: "/services", label: "Marketplace", icon: Store },
  { href: "/proposals", label: "Briefs", icon: Sparkles },
  { href: "/bookings", label: "Bookings", icon: CalendarCheck },
  { href: "/messages", label: "Messages", icon: Mail },
  { href: "/dd-room", label: "DD Room", icon: ShieldCheck },
  { href: "/news", label: "News", icon: Newspaper },
  { href: "/community", label: "Community", icon: Users },
  { href: "/admin", label: "Admin", icon: Lock, roles: ["admin"] as Role[] },
];

export function Sidebar({
  user,
}: {
  user: { name: string; role: Role; avatarUrl?: string; verified?: boolean; subtitle?: string };
}) {
  const pathname = usePathname();

  const items = NAV.filter((n) => !n.roles || n.roles.includes(user.role));

  return (
    <aside className="hidden lg:flex w-64 shrink-0 flex-col border-r border-border bg-bg sticky top-0 h-screen">
      <div className="px-6 pt-6 pb-4 flex items-center gap-2">
        <div className="h-9 w-9 rounded-xl bg-primary-soft flex items-center justify-center">
          <Rocket size={18} className="text-primary" />
        </div>
        <div className="flex flex-col">
          <Logo size="md" />
          <span className="text-[10px] uppercase tracking-widest text-text-dim font-mono">
            Startup Ecosystem
          </span>
        </div>
      </div>

      <div className="px-4 mt-2">
        <Link href="/compose">
          <Button className="w-full" size="md">
            <Plus size={16} /> Create Post
          </Button>
        </Link>
      </div>

      <nav className="mt-6 px-3 flex-1 overflow-y-auto">
        <ul className="space-y-1">
          {items.map(({ href, label, icon: Icon }) => {
            const active = pathname === href || pathname.startsWith(href + "/");
            return (
              <li key={href}>
                <Link
                  href={href}
                  className={cn(
                    "flex items-center gap-3 px-3 h-10 rounded-lg text-sm font-medium transition",
                    active
                      ? "bg-primary text-white"
                      : "text-text-muted hover:text-text hover:bg-surface-2"
                  )}
                >
                  <Icon size={18} />
                  <span>{label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>

      <div className="px-4 py-4 border-t border-border space-y-1">
        <Link
          href="/help"
          className="flex items-center gap-3 px-3 h-9 rounded-lg text-sm text-text-muted hover:text-text hover:bg-surface-2"
        >
          <HelpCircle size={16} /> Help
        </Link>
        <Link
          href="/privacy"
          className="flex items-center gap-3 px-3 h-9 rounded-lg text-sm text-text-muted hover:text-text hover:bg-surface-2"
        >
          <Lock size={16} /> Privacy
        </Link>
        <div className="mt-3 flex items-center gap-3 px-2 py-2 rounded-lg">
          <Avatar name={user.name} src={user.avatarUrl} size="sm" />
          <div className="min-w-0">
            <div className="text-sm font-medium truncate flex items-center gap-1">
              {user.name}
              {user.verified && <VerifiedBadge size={12} />}
            </div>
            <div className="text-[11px] text-text-dim truncate">
              {user.subtitle ?? ROLE_LABEL[user.role]}
            </div>
          </div>
        </div>
      </div>
    </aside>
  );
}
