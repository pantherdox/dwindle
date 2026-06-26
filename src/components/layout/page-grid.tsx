import { cn } from "@/lib/cn";

export function PageGrid({
  children,
  rightRail,
  className,
}: {
  children: React.ReactNode;
  rightRail?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("px-6 py-6 mx-auto max-w-7xl", className)}>
      <div
        className={cn(
          "grid gap-6 grid-cols-1",
          rightRail ? "xl:grid-cols-[1fr_320px]" : ""
        )}
      >
        <div className="min-w-0 space-y-4">{children}</div>
        {rightRail && (
          <aside className="hidden xl:block space-y-4">{rightRail}</aside>
        )}
      </div>
    </div>
  );
}
