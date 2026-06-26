import { PageGrid } from "@/components/layout/page-grid";
import { Skeleton } from "@/components/ui/skeleton";

export default function Loading() {
  return (
    <PageGrid>
      <Skeleton className="h-12 w-1/3" />
      <Skeleton className="h-10 w-1/2" />
      <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
        {Array.from({ length: 6 }).map((_, i) => (
          <Skeleton key={i} className="h-48" />
        ))}
      </div>
    </PageGrid>
  );
}
