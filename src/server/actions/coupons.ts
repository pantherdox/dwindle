"use server";
//
// Phase 7.7 — Admin-only coupon management.
//
// We don't sync these to Stripe/Razorpay automatically — operators create a
// matching coupon on each provider with the same code, and we use the code
// as the join key at Checkout time. The local Coupon doc exists mainly to
// validate codes server-side before kicking off Checkout and to power the
// admin overview.

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { Coupon } from "@/models/Billing";
import { requireAdmin, toId } from "./_util";

const CreateCoupon = z.object({
  code: z.string().trim().toUpperCase().min(2).max(40),
  kind: z.enum(["percent", "free-months"]),
  percentOff: z.number().int().min(1).max(100).optional(),
  freeMonths: z.number().int().min(1).max(36).optional(),
  appliesTo: z.array(
    z.enum(["founder-pro", "investor-pro", "consultant-pro", "enterprise"])
  ).default([]),
  maxRedemptions: z.number().int().positive().optional(),
  expiresAt: z.string().datetime().optional(),
});

export async function adminCreateCoupon(input: z.infer<typeof CreateCoupon>) {
  await requireAdmin();
  const data = CreateCoupon.parse(input);
  if (data.kind === "percent" && !data.percentOff) throw new Error("PERCENT_REQUIRED");
  if (data.kind === "free-months" && !data.freeMonths) throw new Error("FREE_MONTHS_REQUIRED");
  await Coupon.create({
    code: data.code,
    kind: data.kind,
    percentOff: data.percentOff,
    freeMonths: data.freeMonths,
    appliesTo: data.appliesTo,
    maxRedemptions: data.maxRedemptions,
    expiresAt: data.expiresAt ? new Date(data.expiresAt) : undefined,
    active: true,
  });
  revalidatePath("/admin/coupons");
  return { ok: true };
}

export async function adminListCoupons() {
  await requireAdmin();
  const rows = await Coupon.find({}).sort({ createdAt: -1 }).limit(200).lean<{
    _id?: unknown;
    code?: string;
    kind?: string;
    percentOff?: number;
    freeMonths?: number;
    appliesTo?: string[];
    maxRedemptions?: number;
    redeemed?: number;
    expiresAt?: Date;
    active?: boolean;
    createdAt?: Date;
  }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    code: r.code ?? "",
    kind: (r.kind as "percent" | "free-months") ?? "percent",
    percentOff: r.percentOff ?? 0,
    freeMonths: r.freeMonths ?? 0,
    appliesTo: r.appliesTo ?? [],
    maxRedemptions: r.maxRedemptions ?? 0,
    redeemed: r.redeemed ?? 0,
    expiresAt: r.expiresAt ? r.expiresAt.toISOString() : null,
    active: !!r.active,
    createdAt: r.createdAt ? r.createdAt.toISOString() : "",
  }));
}

const ToggleCoupon = z.object({ id: z.string().min(1), active: z.boolean() });

export async function adminSetCouponActive(input: z.infer<typeof ToggleCoupon>) {
  await requireAdmin();
  const { id, active } = ToggleCoupon.parse(input);
  await Coupon.updateOne({ _id: id }, { $set: { active } });
  revalidatePath("/admin/coupons");
  return { ok: true };
}
