"use client";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";

export function ErrorState({
  title = "Something went wrong",
  error,
  reset,
}: {
  title?: string;
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <div className="px-6 py-12 max-w-2xl mx-auto">
      <Card className="p-8 text-center">
        <h2 className="font-display text-xl font-semibold">{title}</h2>
        <p className="text-sm text-text-muted mt-2">
          {error.message || "An unexpected error occurred while loading this page."}
        </p>
        {error.digest && (
          <p className="font-mono text-[10px] text-text-dim mt-2">ref {error.digest}</p>
        )}
        <Button onClick={reset} className="mt-6">
          Try again
        </Button>
      </Card>
    </div>
  );
}
