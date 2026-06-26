import Link from "next/link";
import { Plus } from "lucide-react";
import { Card, CardBody, CardHeader } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { adminListEditorials } from "@/server/actions/news";

export default async function EditorialAdminPage() {
  const rows = await adminListEditorials();
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-xl font-semibold">Editorial CMS</h2>
          <p className="text-sm text-text-muted">
            Draft, schedule, or publish editorial pieces.
          </p>
        </div>
        <Link href="/admin/editorial/new">
          <Button>
            <Plus size={14} /> New piece
          </Button>
        </Link>
      </div>

      <Card>
        <CardHeader>
          <h3 className="font-display text-base font-semibold">All pieces</h3>
        </CardHeader>
        <CardBody>
          {rows.length === 0 ? (
            <p className="text-sm text-text-muted">No editorials yet.</p>
          ) : (
            <ul className="divide-y divide-border -my-3">
              {rows.map((r) => (
                <li key={r.id} className="py-3 flex items-center gap-3">
                  <div className="flex-1 min-w-0">
                    <Link
                      href={`/admin/editorial/${r.id}`}
                      className="text-sm font-medium hover:text-primary"
                    >
                      {r.title || "Untitled"}
                    </Link>
                    <div className="text-xs text-text-dim mt-0.5">
                      {r.authorName || "—"}
                      {r.publishedAt && ` · published ${new Date(r.publishedAt).toLocaleDateString()}`}
                      {r.publishAt && r.status === "scheduled" &&
                        ` · scheduled ${new Date(r.publishAt).toLocaleString()}`}
                    </div>
                  </div>
                  <Badge
                    tone={
                      r.status === "published"
                        ? "accent"
                        : r.status === "scheduled"
                        ? "warning"
                        : "neutral"
                    }
                  >
                    {r.status}
                  </Badge>
                </li>
              ))}
            </ul>
          )}
        </CardBody>
      </Card>
    </div>
  );
}
