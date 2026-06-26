"use client";
import { ErrorState } from "@/components/ui/error-state";

export default function AppError({
  error,
  unstable_retry,
}: {
  error: Error & { digest?: string };
  unstable_retry: () => void;
}) {
  return <ErrorState error={error} reset={unstable_retry} />;
}
