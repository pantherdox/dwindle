import {
  KYC_PROVIDER,
  PERSONA_API_KEY,
  PERSONA_TEMPLATE_ID,
  ONFIDO_API_TOKEN,
  ONFIDO_WORKFLOW_ID,
} from "./config";

export type KycInquiryHandle = {
  provider: "persona" | "onfido" | "manual";
  inquiryId: string;
  url?: string;
  status: "pending" | "passed" | "failed" | "unavailable";
};

// Creates a KYC inquiry/inviation for an investor. The Persona/Onfido
// branches do the minimal create-inquiry POST; the resulting URL is sent back
// to the client to render in an iframe or open in a new tab. When no provider
// is configured we return a "manual" handle and rely on the admin queue.
export async function createInvestorKycInquiry(input: {
  userId: string;
  email: string;
  name: string;
}): Promise<KycInquiryHandle> {
  if (KYC_PROVIDER === "persona" && PERSONA_API_KEY && PERSONA_TEMPLATE_ID) {
    try {
      const res = await fetch("https://api.withpersona.com/api/v1/inquiries", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${PERSONA_API_KEY}`,
          "Content-Type": "application/json",
          "Persona-Version": "2023-01-05",
        },
        body: JSON.stringify({
          data: {
            attributes: {
              "inquiry-template-id": PERSONA_TEMPLATE_ID,
              "reference-id": input.userId,
              "name-first": input.name.split(" ")[0],
              "name-last": input.name.split(" ").slice(1).join(" "),
              "email-address": input.email,
            },
          },
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const body = (await res.json().catch(() => null)) as {
        data?: { id?: string; attributes?: { "session-url"?: string } };
      } | null;
      const id = body?.data?.id;
      const url = body?.data?.attributes?.["session-url"];
      if (!id) return { provider: "manual", inquiryId: "", status: "unavailable" };
      return { provider: "persona", inquiryId: id, url, status: "pending" };
    } catch {
      return { provider: "manual", inquiryId: "", status: "unavailable" };
    }
  }

  if (KYC_PROVIDER === "onfido" && ONFIDO_API_TOKEN && ONFIDO_WORKFLOW_ID) {
    try {
      const applicantRes = await fetch("https://api.onfido.com/v3.6/applicants", {
        method: "POST",
        headers: {
          Authorization: `Token token=${ONFIDO_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          first_name: input.name.split(" ")[0],
          last_name: input.name.split(" ").slice(1).join(" ") || "—",
          email: input.email,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const applicant = (await applicantRes.json().catch(() => null)) as {
        id?: string;
      } | null;
      if (!applicant?.id) return { provider: "manual", inquiryId: "", status: "unavailable" };
      const runRes = await fetch("https://api.onfido.com/v3.6/workflow_runs", {
        method: "POST",
        headers: {
          Authorization: `Token token=${ONFIDO_API_TOKEN}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          applicant_id: applicant.id,
          workflow_id: ONFIDO_WORKFLOW_ID,
        }),
        signal: AbortSignal.timeout(10_000),
      });
      const run = (await runRes.json().catch(() => null)) as {
        id?: string;
        link?: { url?: string };
      } | null;
      if (!run?.id) return { provider: "manual", inquiryId: "", status: "unavailable" };
      return {
        provider: "onfido",
        inquiryId: run.id,
        url: run.link?.url,
        status: "pending",
      };
    } catch {
      return { provider: "manual", inquiryId: "", status: "unavailable" };
    }
  }

  return { provider: "manual", inquiryId: "", status: "unavailable" };
}
