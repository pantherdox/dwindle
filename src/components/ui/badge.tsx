import * as React from "react";
import { cn } from "@/lib/cn";

type Tone =
  | "neutral"
  | "primary"
  | "accent"
  | "warning"
  | "danger"
  | "info"
  | "outline";

const tones: Record<Tone, string> = {
  neutral: "bg-surface-2 text-text-muted",
  primary: "bg-primary-soft text-primary",
  accent: "bg-accent-soft text-accent",
  warning: "bg-warning/15 text-warning",
  danger: "bg-danger/15 text-danger",
  info: "bg-info/15 text-info",
  outline: "border border-border-strong text-text-muted",
};

export function Badge({
  className,
  tone = "neutral",
  ...props
}: React.HTMLAttributes<HTMLSpanElement> & { tone?: Tone }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium",
        tones[tone],
        className
      )}
      {...props}
    />
  );
}
