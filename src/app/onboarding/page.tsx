"use client";
import { useState } from "react";
import Link from "next/link";
import { Rocket, TrendingUp, Scale, Calculator, ArrowRight } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Role } from "@/lib/types";

const ROLES: {
  value: Role;
  label: string;
  icon: React.ComponentType<{ size?: number; className?: string }>;
}[] = [
  { value: "founder", label: "Founder", icon: Rocket },
  { value: "investor", label: "Investor", icon: TrendingUp },
  { value: "lawyer", label: "Lawyer", icon: Scale },
  { value: "ca", label: "Accountant", icon: Calculator },
];

export default function OnboardingPage() {
  const [selected, setSelected] = useState<Role>("founder");

  return (
    <div className="min-h-screen bg-bg flex flex-col">
      <header className="px-8 py-6">
        <Logo size="md" />
      </header>

      <main className="flex-1 flex flex-col items-center justify-center px-6">
        <div className="w-full max-w-3xl">
          <h1 className="text-center font-display text-5xl md:text-6xl font-semibold leading-tight tracking-tight">
            Your role in the
            <br /> ecosystem?
          </h1>

          <div className="mt-14 grid grid-cols-2 gap-4">
            {ROLES.map(({ value, label, icon: Icon }) => {
              const active = selected === value;
              const isFounder = value === "founder";
              return (
                <button
                  key={value}
                  onClick={() => setSelected(value)}
                  className={cn(
                    "group rounded-2xl border bg-surface px-6 py-10 transition text-left",
                    active
                      ? isFounder
                        ? "border-accent glow-accent"
                        : "border-primary glow-primary"
                      : "border-border hover:border-border-strong"
                  )}
                >
                  <div className="flex flex-col items-center gap-4">
                    <Icon
                      size={28}
                      className={cn(
                        "transition",
                        active
                          ? isFounder
                            ? "text-accent"
                            : "text-primary"
                          : "text-text-muted group-hover:text-text"
                      )}
                    />
                    <span className="font-display text-xl font-medium">
                      {label}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="mt-16 flex flex-col items-center gap-3">
            <Link
              href={{ pathname: "/signup", query: { role: selected } }}
              className="w-full max-w-md"
            >
              <Button size="lg" className="w-full">
                Continue <ArrowRight size={16} />
              </Button>
            </Link>
            <span className="font-mono text-[11px] tracking-widest text-text-dim uppercase">
              You can always change this later.
            </span>
          </div>
        </div>
      </main>
    </div>
  );
}
