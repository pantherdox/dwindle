import { PageGrid } from "@/components/layout/page-grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageGrid>
      <Skeleton className="h-20" />
      <Skeleton className="h-56" />
      <Skeleton className="h-56" />
      <Skeleton className="h-56" />
    </PageGrid>
  );
}
