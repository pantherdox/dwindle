export type Role = "founder" | "investor" | "lawyer" | "ca" | "admin";

export const ROLE_LABEL: Record<Role, string> = {
  founder: "Founder",
  investor: "Investor",
  lawyer: "Lawyer",
  ca: "Accountant",
  admin: "Admin",
};

export type VerificationStatus = "none" | "pending" | "verified" | "rejected";
export type VerificationLevel = "basic" | "enhanced";

export type VerificationDoc = {
  type: string;
  url: string;
  uploadedAt?: string;
};

export type Verification = {
  status: VerificationStatus;
  level: VerificationLevel;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  rejectionReason?: string;
  docs: VerificationDoc[];
  fields?: Record<string, string>;
  autoCheck?: {
    provider?: string;
    status?: "passed" | "failed" | "pending" | "unavailable";
    ref?: string;
    checkedAt?: string;
  };
};

export type StartupStage =
  | "idea"
  | "pre-seed"
  | "seed"
  | "series-a"
  | "series-b"
  | "series-c+"
  | "growth";

export type Visibility = "public" | "investor-only" | "unlisted";

export type InterestStatus = "interested" | "in-discussion" | "soft-committed" | "committed" | "passed";
