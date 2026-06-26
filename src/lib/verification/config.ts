// Threshold of *distinct* reporters that auto-triggers a shadow-ban.
// Configurable per Phase 4.7. Default 3 per the acceptance criteria.
export const SHADOW_BAN_THRESHOLD = Number(
  process.env.SHADOW_BAN_THRESHOLD ?? 3
);

// KYC provider selection — Phase 4.3 lists Persona OR Onfido. We default to
// "manual" so dev installs work without external accounts. Set
// KYC_PROVIDER=persona or =onfido in production once accounts are provisioned.
export const KYC_PROVIDER = (
  process.env.KYC_PROVIDER ?? "manual"
).toLowerCase() as "persona" | "onfido" | "manual";

export const PERSONA_TEMPLATE_ID = process.env.PERSONA_TEMPLATE_ID;
export const PERSONA_API_KEY = process.env.PERSONA_API_KEY;
export const ONFIDO_API_TOKEN = process.env.ONFIDO_API_TOKEN;
export const ONFIDO_WORKFLOW_ID = process.env.ONFIDO_WORKFLOW_ID;

// Optional public LinkedIn OAuth + DPIIT lookup. When unset, those calls
// fall back to "unavailable" and the submission is queued for manual review.
export const LINKEDIN_CLIENT_ID = process.env.LINKEDIN_CLIENT_ID;
export const LINKEDIN_CLIENT_SECRET = process.env.LINKEDIN_CLIENT_SECRET;
export const DPIIT_LOOKUP_URL = process.env.DPIIT_LOOKUP_URL;

// Required for AI moderation. Without it, content is unflagged but pass-through.
export const OPENAI_API_KEY = process.env.OPENAI_API_KEY;

// Shared secret for the moderation re-scan cron route.
export const MODERATION_CRON_SECRET = process.env.MODERATION_CRON_SECRET;
