import { PageGrid } from "@/components/layout/page-grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageGrid>
      <Skeleton className="h-20 w-2/3" />
      <Skeleton className="h-64" />
      <Skeleton className="h-64" />
    </PageGrid>
  );
}
