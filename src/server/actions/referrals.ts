"use server";
//
// Phase 7.7 — Single-use referral codes.
//
// Each user gets a personal code on demand (`getOrCreateMyReferralCode`).
// Codes are stored on the User doc. At signup, a code can be redeemed via
// `claimReferralCode(code)` which:
//   1) Validates the code exists and isn't self-referring
//   2) Sets `billing.referredBy` on the new user
//   3) Optionally credits the inviter (out of scope here; record-only)
//
// We don't bake referral codes into Coupons — that's a separate concept.

import { z } from "zod";
import crypto from "node:crypto";
import { User } from "@/models/User";
import { requireAuth, toId } from "./_util";
import { connectDB } from "@/lib/db";

function generateCode(seed?: string): string {
  // Short, unambiguous: 8 chars from a 32-char alphabet. The seed scopes
  // collisions to per-user retries.
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const buf = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) out += alphabet[buf[i] % alphabet.length];
  void seed;
  return out;
}

export async function getOrCreateMyReferralCode() {
  const ctx = await requireAuth();
  const me = await User.findById(ctx.userId).select("billing.referralCode").lean<{
    billing?: { referralCode?: string };
  }>();
  if (me?.billing?.referralCode) return { code: me.billing.referralCode };

  // Try a handful of times to avoid the (vanishingly rare) collision against
  // the sparse-unique index.
  for (let attempt = 0; attempt < 6; attempt++) {
    const code = generateCode(ctx.userId);
    try {
      await User.updateOne(
        { _id: ctx.userId, "billing.referralCode": { $exists: false } },
        { $set: { "billing.referralCode": code } }
      );
      const after = await User.findById(ctx.userId).select("billing.referralCode").lean<{
        billing?: { referralCode?: string };
      }>();
      if (after?.billing?.referralCode) return { code: after.billing.referralCode };
    } catch (e) {
      if ((e as { code?: number }).code !== 11000) throw e;
    }
  }
  throw new Error("REFERRAL_CODE_GEN_FAILED");
}

const ClaimCode = z.object({ code: z.string().trim().toUpperCase().min(4).max(40) });

// Called from the onboarding step. Records the referrer; does NOT prevent
// signup if the code is bad — we just skip the credit.
export async function claimReferralCode(input: z.infer<typeof ClaimCode>) {
  const ctx = await requireAuth();
  const { code } = ClaimCode.parse(input);
  await connectDB();
  const inviter = await User.findOne({ "billing.referralCode": code })
    .select("_id")
    .lean<{ _id?: unknown }>();
  if (!inviter) return { ok: false, reason: "NOT_FOUND" };
  if (toId(inviter._id) === ctx.userId) return { ok: false, reason: "SELF_REFERRAL" };
  await User.updateOne(
    { _id: ctx.userId },
    { $set: { "billing.referredBy": code } }
  );
  return { ok: true };
}
