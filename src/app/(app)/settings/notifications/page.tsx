import { auth } from "@/lib/auth";
import { redirect } from "next/navigation";
import { getPreferences } from "@/server/actions/notifications";
import { getNewsletterPref } from "@/server/actions/news";
import { NotificationPrefsForm } from "@/components/settings/notification-prefs-form";
import { NewsletterToggle } from "@/components/settings/newsletter-toggle";

export default async function NotificationSettingsPage() {
  const session = await auth();
  if (!session?.user?.id) redirect("/login");

  const [prefs, newsletter] = await Promise.all([getPreferences(), getNewsletterPref()]);
  return (
    <div className="px-6 py-6 max-w-3xl mx-auto">
      <h1 className="text-2xl font-display mb-1">Notifications</h1>
      <p className="text-sm text-text-muted mb-6">
        Choose where and how often Dwindle should reach you.
      </p>
      <div className="space-y-6">
        <NewsletterToggle initial={newsletter} />
        <NotificationPrefsForm initial={prefs} />
      </div>
    </div>
  );
}
