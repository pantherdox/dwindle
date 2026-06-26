import { auth } from "@/lib/auth";
import { connectDB } from "@/lib/db";
import type { Role } from "@/lib/types";

export type AuthCtx = { userId: string; role?: Role; verified?: boolean };

export async function requireAuth(): Promise<AuthCtx> {
  const session = await auth();
  if (!session?.user?.id) throw new Error("UNAUTHORIZED");
  await connectDB();
  return { userId: session.user.id, role: session.user.role, verified: session.user.verified };
}

export async function requireAdmin(): Promise<AuthCtx> {
  const ctx = await requireAuth();
  if (ctx.role !== "admin") throw new Error("FORBIDDEN");
  return ctx;
}

export function withAuth<TArg, TResult>(
  action: (ctx: AuthCtx, input: TArg) => Promise<TResult>
) {
  return async (input: TArg): Promise<TResult> => {
    const ctx = await requireAuth();
    return action(ctx, input);
  };
}

export function timeAgo(d: Date | string | number): string {
  const t = typeof d === "object" ? d.getTime() : new Date(d).getTime();
  const s = Math.max(1, Math.floor((Date.now() - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.floor(m / 60);
  if (h < 24) return `${h}h ago`;
  const days = Math.floor(h / 24);
  if (days < 7) return `${days}d ago`;
  const w = Math.floor(days / 7);
  if (w < 5) return `${w}w ago`;
  const mo = Math.floor(days / 30);
  if (mo < 12) return `${mo}mo ago`;
  return `${Math.floor(days / 365)}y ago`;
}

export function toId(v: unknown): string {
  if (!v) return "";
  if (typeof v === "string") return v;
  if (typeof v === "object" && v !== null && "toString" in v)
    return (v as { toString(): string }).toString();
  return String(v);
}
