"use server";
import { z } from "zod";
import { revalidatePath } from "next/cache";
import { User } from "@/models/User";
import { requireAuth } from "./_util";

// India GSTIN: 15 chars — 2 digit state + 10 char PAN + 1 entity + 1 Z + 1 check.
const GSTIN_REGEX = /^[0-9]{2}[A-Z]{5}[0-9]{4}[A-Z]{1}[1-9A-Z]{1}Z[0-9A-Z]{1}$/;

const UpdateBilling = z.object({
  gstin: z.string().max(15).optional(),
  billingAddress: z.string().max(500).optional(),
});

export async function updateBillingInfo(input: z.infer<typeof UpdateBilling>) {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer" && ctx.role !== "ca") throw new Error("NOT_A_PROFESSIONAL");
  const data = UpdateBilling.parse(input);
  if (data.gstin && !GSTIN_REGEX.test(data.gstin)) throw new Error("INVALID_GSTIN");
  await User.updateOne(
    { _id: ctx.userId },
    {
      $set: {
        "consultant.gstin": data.gstin ?? "",
        "consultant.billingAddress": data.billingAddress ?? "",
      },
    }
  );
  revalidatePath("/settings/billing");
  revalidatePath("/services/manage");
  return { ok: true };
}
