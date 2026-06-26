import { cn } from "@/lib/cn";

export function Logo({
  className,
  size = "md",
}: {
  className?: string;
  size?: "sm" | "md" | "lg";
}) {
  const cls =
    size === "lg" ? "text-2xl" : size === "sm" ? "text-base" : "text-xl";
  return (
    <span
      className={cn(
        "font-display font-bold tracking-tight bg-gradient-to-r from-primary via-fuchsia-400 to-primary bg-clip-text text-transparent",
        cls,
        className
      )}
    >
      dwindle
    </span>
  );
}
