import * as React from "react";
import { cn } from "@/lib/cn";

type Variant = "primary" | "secondary" | "ghost" | "accent" | "outline" | "danger";
type Size = "sm" | "md" | "lg";

const variants: Record<Variant, string> = {
  primary:
    "bg-primary text-white hover:bg-primary-hover shadow-[0_0_24px_-8px_rgba(139,92,246,0.6)]",
  secondary:
    "bg-surface-2 text-text hover:bg-[color-mix(in_srgb,var(--surface-2)_80%,white)] border border-border",
  ghost: "text-text-muted hover:text-text hover:bg-surface-2",
  accent:
    "bg-accent text-[#0a1f17] font-semibold hover:bg-accent-hover",
  outline:
    "border border-border-strong text-text hover:bg-surface-2",
  danger:
    "bg-danger text-white hover:bg-[color-mix(in_srgb,var(--danger)_85%,black)]",
};

const sizes: Record<Size, string> = {
  sm: "h-8 px-3 text-xs rounded-md",
  md: "h-10 px-4 text-sm rounded-lg",
  lg: "h-12 px-6 text-base rounded-full",
};

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: Variant;
  size?: Size;
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    { className, variant = "primary", size = "md", ...props },
    ref
  ) {
    return (
      <button
        ref={ref}
        className={cn(
          "inline-flex items-center justify-center gap-2 font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/60 disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap",
          variants[variant],
          sizes[size],
          className
        )}
        {...props}
      />
    );
  }
);
