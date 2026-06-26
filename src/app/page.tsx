import Link from "next/link";
import { ArrowRight, ShieldCheck, Rocket, Briefcase } from "lucide-react";
import { Logo } from "@/components/brand/logo";
import { Button } from "@/components/ui/button";

export default function LandingPage() {
  return (
    <div className="min-h-screen bg-bg relative overflow-hidden">
      <div className="absolute inset-0 -z-10">
        <div className="absolute -top-40 -left-40 w-[600px] h-[600px] rounded-full bg-primary/20 blur-3xl" />
        <div className="absolute top-1/2 -right-40 w-[500px] h-[500px] rounded-full bg-accent/10 blur-3xl" />
      </div>

      <header className="px-8 py-6 flex items-center justify-between">
        <Logo size="lg" />
        <nav className="flex items-center gap-3">
          <Link
            href="/login"
            className="text-sm text-text-muted hover:text-text px-4 h-10 inline-flex items-center"
          >
            Sign in
          </Link>
          <Link href="/onboarding">
            <Button size="md">Get Started</Button>
          </Link>
        </nav>
      </header>

      <section className="px-8 pt-20 pb-32 max-w-6xl mx-auto text-center">
        <span className="inline-flex items-center gap-2 px-3 py-1 rounded-full border border-border-strong bg-surface/60 text-xs font-mono text-text-muted">
          <span className="h-1.5 w-1.5 rounded-full bg-accent animate-pulse" />
          NOW IN BETA · STARTUP ECOSYSTEM
        </span>

        <h1 className="mt-8 font-display text-6xl md:text-7xl font-semibold leading-[1.05] tracking-tight">
          Where the startup
          <br />
          <span className="bg-gradient-to-r from-primary via-fuchsia-400 to-accent bg-clip-text text-transparent">
            economy lives.
          </span>
        </h1>
        <p className="mt-6 text-lg text-text-muted max-w-2xl mx-auto">
          Dwindle is the operating system for founders, investors, lawyers and CAs.
          List your idea, discover deal flow, manage diligence and book trusted
          experts — all in one verified network.
        </p>

        <div className="mt-10 flex items-center justify-center gap-3">
          <Link href="/onboarding">
            <Button size="lg">
              Join the network <ArrowRight size={16} />
            </Button>
          </Link>
          <Link href="/home">
            <Button size="lg" variant="outline">
              Explore Dwindle
            </Button>
          </Link>
        </div>

        <div className="mt-20 grid sm:grid-cols-3 gap-4 text-left">
          <FeatureCard
            icon={<Rocket size={18} className="text-accent" />}
            title="For Founders"
            body="List your startup, share milestones, raise capital and find the legal & finance help you need."
          />
          <FeatureCard
            icon={<Briefcase size={18} className="text-primary" />}
            title="For Investors"
            body="Curated deal flow, co-investor visibility, milestone tracking and a private diligence room."
          />
          <FeatureCard
            icon={<ShieldCheck size={18} className="text-accent" />}
            title="For Professionals"
            body="Reach early-stage startups directly with packaged services, proposals and a verified profile."
          />
        </div>
      </section>
    </div>
  );
}

function FeatureCard({
  icon,
  title,
  body,
}: {
  icon: React.ReactNode;
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-2xl border border-border bg-surface/60 p-6 hover:border-border-strong transition">
      <div className="h-9 w-9 rounded-xl bg-bg-elevated flex items-center justify-center mb-4">
        {icon}
      </div>
      <h3 className="font-display text-lg font-semibold mb-1">{title}</h3>
      <p className="text-sm text-text-muted leading-relaxed">{body}</p>
    </div>
  );
}
