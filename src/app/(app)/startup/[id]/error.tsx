"use client";
import { ErrorState } from "@/components/ui/error-state";
export default function E({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return <ErrorState title="Could not load this startup" error={error} reset={unstable_retry} />;
}
