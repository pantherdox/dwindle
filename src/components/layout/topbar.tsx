import { Settings } from "lucide-react";
import { Avatar } from "@/components/ui/avatar";
import { NotificationBell, type NotificationBellInitial } from "./notification-bell";
import { GlobalSearch } from "./global-search";

export function Topbar({
  user,
  searchPlaceholder = "Search startups, investors, or posts…",
  notifications,
}: {
  user: { id?: string; name: string; avatarUrl?: string };
  searchPlaceholder?: string;
  notifications?: NotificationBellInitial;
}) {
  return (
    <header className="sticky top-0 z-30 h-16 border-b border-border bg-bg/80 backdrop-blur supports-[backdrop-filter]:bg-bg/60">
      <div className="h-full px-6 flex items-center gap-4">
        <GlobalSearch placeholder={searchPlaceholder} />
        {user.id && notifications ? (
          <NotificationBell userId={user.id} initial={notifications} />
        ) : (
          <span className="h-10 w-10" />
        )}
        <a
          href="/settings"
          aria-label="Settings"
          className="h-10 w-10 rounded-xl flex items-center justify-center text-text-muted hover:text-text hover:bg-surface-2 transition"
        >
          <Settings size={18} />
        </a>
        <Avatar name={user.name} src={user.avatarUrl} size="md" ring="primary" />
      </div>
    </header>
  );
}
