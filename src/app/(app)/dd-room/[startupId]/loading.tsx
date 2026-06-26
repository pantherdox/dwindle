import { PageGrid } from "@/components/layout/page-grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageGrid>
      <Skeleton className="h-12" />
      <Skeleton className="h-96" />
    </PageGrid>
  );
}
