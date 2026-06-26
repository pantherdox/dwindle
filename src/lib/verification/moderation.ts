import { OPENAI_API_KEY } from "./config";

export type ModerationResult = {
  flagged: boolean;
  categories: string[];
  score?: number;
  raw?: unknown;
  available: boolean;
};

// Calls OpenAI's moderation endpoint. We do NOT block — only flag — so the
// caller stores a ModerationFlag record when `flagged` is true and continues
// the original mutation. If the API key isn't set we return `available: false`
// and the caller treats content as un-flagged.
export async function moderateText(text: string): Promise<ModerationResult> {
  if (!OPENAI_API_KEY) {
    return { flagged: false, categories: [], available: false };
  }
  if (!text.trim()) {
    return { flagged: false, categories: [], available: true };
  }
  try {
    const res = await fetch("https://api.openai.com/v1/moderations", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${OPENAI_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: "omni-moderation-latest",
        input: text.slice(0, 10_000),
      }),
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { flagged: false, categories: [], available: false };
    }
    const body = (await res.json()) as {
      results?: {
        flagged?: boolean;
        categories?: Record<string, boolean>;
        category_scores?: Record<string, number>;
      }[];
    };
    const r = body.results?.[0];
    if (!r) return { flagged: false, categories: [], available: true };
    const categories = Object.entries(r.categories ?? {})
      .filter(([, v]) => v)
      .map(([k]) => k);
    const score = Math.max(0, ...Object.values(r.category_scores ?? { _: 0 }));
    return {
      flagged: !!r.flagged,
      categories,
      score,
      raw: r,
      available: true,
    };
  } catch {
    return { flagged: false, categories: [], available: false };
  }
}
