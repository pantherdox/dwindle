import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { connectDB } from "@/lib/db";
import { User } from "@/models/User";

const Body = z.object({
  email: z.string().email(),
  password: z.string().min(8),
  name: z.string().min(2),
  role: z.enum(["founder", "investor", "lawyer", "ca"]),
  // Phase 7 — billing identity captured at signup. `country` routes the user
  // to Stripe vs Razorpay; `referralCode` opens the loop on the inviter's
  // future credit (recorded only).
  country: z.string().min(2).max(8).optional(),
  referralCode: z.string().trim().toUpperCase().max(40).optional(),
});

export async function POST(req: Request) {
  const json = await req.json().catch(() => null);
  const parsed = Body.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid input" }, { status: 400 });
  }
  await connectDB();
  const exists = await User.findOne({ email: parsed.data.email.toLowerCase() });
  if (exists) {
    return NextResponse.json({ error: "Email already in use" }, { status: 409 });
  }
  const passwordHash = await bcrypt.hash(parsed.data.password, 12);

  // Resolve the inviter's user (if the code is valid). We record `referredBy`
  // even if the lookup misses — the empty string is just dropped.
  let referredBy: string | undefined;
  if (parsed.data.referralCode) {
    const inviter = await User.findOne({ "billing.referralCode": parsed.data.referralCode })
      .select("_id")
      .lean<{ _id?: unknown }>();
    if (inviter) referredBy = parsed.data.referralCode;
  }

  const user = await User.create({
    email: parsed.data.email.toLowerCase(),
    name: parsed.data.name,
    passwordHash,
    role: parsed.data.role,
    billing: {
      country: parsed.data.country ?? "US",
      referredBy,
    },
  });
  return NextResponse.json({ id: String(user._id) });
}
