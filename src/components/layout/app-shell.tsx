import { Sidebar } from "./sidebar";
import { Topbar } from "./topbar";
import { PushRegistrar } from "./push-registrar";
import { PresenceBinder } from "./presence-binder";
import type { NotificationBellInitial } from "./notification-bell";
import type { Role } from "@/lib/types";

export function AppShell({
  user,
  children,
  searchPlaceholder,
  notifications,
}: {
  user: {
    id?: string;
    name: string;
    role: Role;
    avatarUrl?: string;
    verified?: boolean;
    subtitle?: string;
  };
  children: React.ReactNode;
  searchPlaceholder?: string;
  notifications?: NotificationBellInitial;
}) {
  return (
    <div className="min-h-screen flex bg-bg">
      <Sidebar user={user} />
      <div className="flex-1 min-w-0 flex flex-col">
        <Topbar user={user} searchPlaceholder={searchPlaceholder} notifications={notifications} />
        <main className="flex-1">{children}</main>
      </div>
      {user.id && (
        <>
          <PushRegistrar />
          <PresenceBinder />
        </>
      )}
    </div>
  );
}
