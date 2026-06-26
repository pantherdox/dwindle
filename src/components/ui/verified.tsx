import { BadgeCheck } from "lucide-react";
import { cn } from "@/lib/cn";

export function VerifiedBadge({
  tone = "primary",
  className,
  size = 14,
}: {
  tone?: "primary" | "accent";
  className?: string;
  size?: number;
}) {
  return (
    <BadgeCheck
      size={size}
      className={cn(
        tone === "primary" ? "text-primary" : "text-accent",
        "inline-block",
        className
      )}
    />
  );
}
