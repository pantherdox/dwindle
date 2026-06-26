"use server";
import { z } from "zod";
import mongoose from "mongoose";
import { revalidatePath } from "next/cache";
import { User } from "@/models/User";
import { AdminAudit } from "@/models/AdminAudit";
import { requireAdmin, requireAuth, toId } from "./_util";
import { checkDPIIT } from "@/lib/verification/dpiit";
import { createInvestorKycInquiry } from "@/lib/verification/kyc";

type VerificationLean = {
  status?: "none" | "pending" | "verified" | "rejected";
  level?: "basic" | "enhanced";
  submittedAt?: Date;
  reviewedAt?: Date;
  reviewedBy?: unknown;
  rejectionReason?: string;
  docs?: { type?: string; url?: string; uploadedAt?: Date }[];
  fields?: Record<string, string>;
  autoCheck?: {
    provider?: string;
    status?: "passed" | "failed" | "pending" | "unavailable";
    ref?: string;
    checkedAt?: Date;
  };
};

type UserLean = {
  _id: unknown;
  email?: string;
  name?: string;
  role?: string;
  verified?: boolean;
  verification?: VerificationLean;
};

export type VerificationView = {
  status: "none" | "pending" | "verified" | "rejected";
  level: "basic" | "enhanced";
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  docs: { type: string; url: string; uploadedAt: string | null }[];
  fields: Record<string, string>;
  autoCheck: {
    provider: string | null;
    status: string | null;
    ref: string | null;
    checkedAt: string | null;
  };
};

function toView(v: VerificationLean | undefined): VerificationView {
  return {
    status: v?.status ?? "none",
    level: v?.level ?? "basic",
    submittedAt: v?.submittedAt ? v.submittedAt.toISOString() : null,
    reviewedAt: v?.reviewedAt ? v.reviewedAt.toISOString() : null,
    rejectionReason: v?.rejectionReason ?? null,
    docs: (v?.docs ?? []).map((d) => ({
      type: d.type ?? "doc",
      url: d.url ?? "",
      uploadedAt: d.uploadedAt ? d.uploadedAt.toISOString() : null,
    })),
    fields: v?.fields ?? {},
    autoCheck: {
      provider: v?.autoCheck?.provider ?? null,
      status: v?.autoCheck?.status ?? null,
      ref: v?.autoCheck?.ref ?? null,
      checkedAt: v?.autoCheck?.checkedAt ? v.autoCheck.checkedAt.toISOString() : null,
    },
  };
}

export async function getOwnVerification(): Promise<{
  role: string | null;
  view: VerificationView;
}> {
  const ctx = await requireAuth();
  const u = await User.findById(ctx.userId).lean<UserLean>();
  return { role: u?.role ?? null, view: toView(u?.verification) };
}

const DocInput = z.object({
  type: z.string().min(1).max(50),
  url: z.string().url(),
});

const FounderSubmit = z.object({
  dpiitNumber: z.string().max(80).optional(),
  gst: z.string().max(40).optional(),
  ein: z.string().max(40).optional(),
  incorporationCertificateUrl: z.string().url(),
  extraDocs: z.array(DocInput).max(10).optional(),
});

export async function submitFounderVerification(
  input: z.infer<typeof FounderSubmit>
) {
  const ctx = await requireAuth();
  if (ctx.role !== "founder") throw new Error("ROLE_MISMATCH");
  const data = FounderSubmit.parse(input);

  const auto = data.dpiitNumber
    ? await checkDPIIT(data.dpiitNumber)
    : { status: "unavailable" as const };

  const docs = [
    { type: "incorporation_certificate", url: data.incorporationCertificateUrl, uploadedAt: new Date() },
    ...(data.extraDocs ?? []).map((d) => ({ ...d, uploadedAt: new Date() })),
  ];

  await User.updateOne(
    { _id: ctx.userId },
    {
      $set: {
        "verification.status": "pending",
        "verification.submittedAt": new Date(),
        "verification.rejectionReason": null,
        "verification.docs": docs,
        "verification.fields": {
          dpiitNumber: data.dpiitNumber ?? "",
          gst: data.gst ?? "",
          ein: data.ein ?? "",
        },
        "verification.autoCheck": {
          provider: "dpiit",
          status: auto.status,
          ref: auto.ref ?? data.dpiitNumber ?? "",
          checkedAt: new Date(),
        },
      },
    }
  );
  revalidatePath("/settings/verification");
  return { ok: true, autoStatus: auto.status };
}

const InvestorSubmit = z.object({
  investorType: z.enum(["angel", "vc", "syndicate", "family-office"]),
  linkedinUrl: z.string().url().optional(),
  linkedinTitle: z.string().max(120).optional(),
  linkedinCompany: z.string().max(120).optional(),
  angellistUrl: z.string().url().optional(),
  proofOfFundsUrl: z.string().url().optional(),
});

export async function submitInvestorVerification(
  input: z.infer<typeof InvestorSubmit>
) {
  const ctx = await requireAuth();
  if (ctx.role !== "investor") throw new Error("ROLE_MISMATCH");
  const data = InvestorSubmit.parse(input);

  const u = await User.findById(ctx.userId).lean<UserLean>();
  if (!u) throw new Error("NOT_FOUND");

  const inquiry = await createInvestorKycInquiry({
    userId: ctx.userId,
    email: u.email ?? "",
    name: u.name ?? "Investor",
  });

  const docs = data.proofOfFundsUrl
    ? [{ type: "proof_of_funds", url: data.proofOfFundsUrl, uploadedAt: new Date() }]
    : [];

  await User.updateOne(
    { _id: ctx.userId },
    {
      $set: {
        "verification.status": "pending",
        "verification.level": "enhanced",
        "verification.submittedAt": new Date(),
        "verification.rejectionReason": null,
        "verification.docs": docs,
        "verification.fields": {
          investorType: data.investorType,
          linkedinUrl: data.linkedinUrl ?? "",
          linkedinTitle: data.linkedinTitle ?? "",
          linkedinCompany: data.linkedinCompany ?? "",
          angellistUrl: data.angellistUrl ?? "",
          kycInquiryUrl: inquiry.url ?? "",
        },
        "verification.autoCheck": {
          provider: inquiry.provider,
          status: inquiry.status,
          ref: inquiry.inquiryId,
          checkedAt: new Date(),
        },
        "investor.investorType": data.investorType,
        "investor.linkedin": data.linkedinUrl,
        "investor.angellistUrl": data.angellistUrl,
      },
    }
  );
  revalidatePath("/settings/verification");
  return { ok: true, kycUrl: inquiry.url ?? null, provider: inquiry.provider };
}

const LawyerSubmit = z.object({
  barRegistration: z.string().min(2).max(80),
  barState: z.string().min(2).max(80),
  barCertificateUrl: z.string().url(),
});

export async function submitLawyerVerification(
  input: z.infer<typeof LawyerSubmit>
) {
  const ctx = await requireAuth();
  if (ctx.role !== "lawyer") throw new Error("ROLE_MISMATCH");
  const data = LawyerSubmit.parse(input);

  await User.updateOne(
    { _id: ctx.userId },
    {
      $set: {
        "verification.status": "pending",
        "verification.submittedAt": new Date(),
        "verification.rejectionReason": null,
        "verification.docs": [
          { type: "bar_certificate", url: data.barCertificateUrl, uploadedAt: new Date() },
        ],
        "verification.fields": {
          barRegistration: data.barRegistration,
          barState: data.barState,
        },
        "verification.autoCheck": {
          provider: "manual-bar",
          status: "unavailable",
          ref: data.barRegistration,
          checkedAt: new Date(),
        },
        "consultant.barRegistration": data.barRegistration,
        "consultant.barState": data.barState,
      },
    }
  );
  revalidatePath("/settings/verification");
  return { ok: true };
}

const CASubmit = z.object({
  icaiNumber: z.string().min(2).max(40),
  icaiLookupUrl: z.string().url().optional(),
  practiceCertificateUrl: z.string().url(),
});

export async function submitCAVerification(input: z.infer<typeof CASubmit>) {
  const ctx = await requireAuth();
  if (ctx.role !== "ca") throw new Error("ROLE_MISMATCH");
  const data = CASubmit.parse(input);

  await User.updateOne(
    { _id: ctx.userId },
    {
      $set: {
        "verification.status": "pending",
        "verification.submittedAt": new Date(),
        "verification.rejectionReason": null,
        "verification.docs": [
          {
            type: "practice_certificate",
            url: data.practiceCertificateUrl,
            uploadedAt: new Date(),
          },
        ],
        "verification.fields": {
          icaiNumber: data.icaiNumber,
          icaiLookupUrl: data.icaiLookupUrl ?? "",
        },
        "verification.autoCheck": {
          provider: "manual-icai",
          status: "unavailable",
          ref: data.icaiNumber,
          checkedAt: new Date(),
        },
        "consultant.icaiNumber": data.icaiNumber,
        "consultant.icaiLookupUrl": data.icaiLookupUrl,
      },
    }
  );
  revalidatePath("/settings/verification");
  return { ok: true };
}

// ---------------- Admin queue + approve/reject ----------------

const ListQueue = z.object({
  status: z.enum(["pending", "verified", "rejected"]).optional(),
  role: z.enum(["founder", "investor", "lawyer", "ca"]).optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(50).optional(),
});

export async function adminListVerificationQueue(
  input: z.infer<typeof ListQueue>
) {
  await requireAdmin();
  const { status = "pending", role, page = 1, limit = 20 } = ListQueue.parse(input);
  const query: Record<string, unknown> = { "verification.status": status };
  if (role) query.role = role;
  const total = await User.countDocuments(query);
  const rows = await User.find(query)
    .sort({ "verification.submittedAt": 1 })
    .skip((page - 1) * limit)
    .limit(limit)
    .lean<UserLean[]>();
  return {
    total,
    page,
    limit,
    items: rows.map((u) => ({
      id: toId(u._id),
      name: u.name ?? "",
      email: u.email ?? "",
      role: u.role ?? "",
      verification: toView(u.verification),
    })),
  };
}

export async function adminGetSubmission(userId: string) {
  await requireAdmin();
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new Error("INVALID_ID");
  const u = await User.findById(userId).lean<UserLean>();
  if (!u) throw new Error("NOT_FOUND");
  return {
    id: toId(u._id),
    name: u.name ?? "",
    email: u.email ?? "",
    role: u.role ?? "",
    verification: toView(u.verification),
  };
}

const Approve = z.object({ userId: z.string().min(1) });

export async function adminApproveVerification(
  input: z.infer<typeof Approve>
) {
  const ctx = await requireAdmin();
  const { userId } = Approve.parse(input);
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new Error("INVALID_ID");
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        verified: true,
        "verification.status": "verified",
        "verification.reviewedAt": new Date(),
        "verification.reviewedBy": ctx.userId,
        "verification.rejectionReason": null,
      },
    }
  );
  await AdminAudit.create({
    admin: ctx.userId,
    action: "verification.approve",
    target: { type: "user", id: userId },
  });
  revalidatePath("/admin/verification");
  return { ok: true };
}

const Reject = z.object({
  userId: z.string().min(1),
  reason: z.string().min(2).max(500),
});

export async function adminRejectVerification(input: z.infer<typeof Reject>) {
  const ctx = await requireAdmin();
  const { userId, reason } = Reject.parse(input);
  if (!mongoose.Types.ObjectId.isValid(userId)) throw new Error("INVALID_ID");
  await User.updateOne(
    { _id: userId },
    {
      $set: {
        verified: false,
        "verification.status": "rejected",
        "verification.reviewedAt": new Date(),
        "verification.reviewedBy": ctx.userId,
        "verification.rejectionReason": reason,
      },
    }
  );
  await AdminAudit.create({
    admin: ctx.userId,
    action: "verification.reject",
    target: { type: "user", id: userId },
    meta: { reason },
  });
  revalidatePath("/admin/verification");
  return { ok: true };
}

export async function adminListAuditLog(limit = 50) {
  await requireAdmin();
  const rows = await AdminAudit.find({})
    .sort({ createdAt: -1 })
    .limit(Math.min(200, Math.max(1, limit)))
    .populate({ path: "admin", select: "name email" })
    .lean<{
      _id: unknown;
      action?: string;
      target?: { type?: string; id?: unknown };
      meta?: Record<string, unknown>;
      createdAt?: Date;
      admin?: { name?: string; email?: string };
    }[]>();
  return rows.map((r) => ({
    id: toId(r._id),
    action: r.action ?? "",
    target: {
      type: r.target?.type ?? "",
      id: r.target?.id ? toId(r.target.id) : "",
    },
    meta: r.meta ?? {},
    createdAt: r.createdAt ? r.createdAt.toISOString() : "",
    adminName: r.admin?.name ?? "Admin",
    adminEmail: r.admin?.email ?? "",
  }));
}
