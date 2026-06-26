// Lightweight spam classifier for community submissions (9.8).
//
// Two layers:
//   1. Keyword heuristics — cheap, runs on every request even without
//      OPENAI_API_KEY. Catches link-spam, all-caps shouting, repeated
//      character runs, and a small known-bad keyword list.
//   2. OpenAI moderation — only if the key is configured. Adds an upper
//      bound score so the heuristics aren't the only signal.
//
// Returns `score ∈ [0,1]`. Callers decide: above SPAM_QUEUE_THRESHOLD, route
// to mod queue; below, publish. A whitelist bypass is checked upstream.

import { moderateText } from "@/lib/verification/moderation";

export const SPAM_QUEUE_THRESHOLD = 0.6;
export const SPAM_WHITELIST_DAYS = 30;

const BAD_KEYWORDS = [
  "viagra",
  "casino",
  "bitcoin doubler",
  "pump and dump",
  "click here to claim",
  "make money fast",
  "free crypto",
  "guaranteed returns",
];

function urlCount(text: string) {
  return (text.match(/https?:\/\/\S+/g) ?? []).length;
}

function uppercaseRatio(text: string) {
  const letters = text.replace(/[^a-zA-Z]/g, "");
  if (letters.length < 20) return 0;
  const upper = letters.replace(/[^A-Z]/g, "").length;
  return upper / letters.length;
}

function repeatedRunRatio(text: string) {
  const runs = text.match(/(.)\1{4,}/g);
  if (!runs) return 0;
  return runs.join("").length / Math.max(text.length, 1);
}

function heuristicScore(text: string): { score: number; reasons: string[] } {
  const t = text.toLowerCase();
  const reasons: string[] = [];
  let score = 0;

  const urls = urlCount(text);
  if (urls >= 3) {
    score += Math.min(0.4, 0.15 * urls);
    reasons.push(`link-heavy (${urls})`);
  }

  const upper = uppercaseRatio(text);
  if (upper > 0.6) {
    score += 0.3;
    reasons.push("shouting");
  }

  const runs = repeatedRunRatio(text);
  if (runs > 0.1) {
    score += 0.2;
    reasons.push("char-runs");
  }

  for (const kw of BAD_KEYWORDS) {
    if (t.includes(kw)) {
      score += 0.5;
      reasons.push(`kw:${kw}`);
      break;
    }
  }

  return { score: Math.min(1, score), reasons };
}

export type SpamCheckResult = {
  score: number;
  reasons: string[];
  shouldQueue: boolean;
  categories: string[];
  raw?: unknown;
};

// `text` typically combines title + body or comment content. Authors who hit
// the whitelist bypass this entirely (checked in the action layer).
export async function classifySpam(text: string): Promise<SpamCheckResult> {
  const h = heuristicScore(text);
  // Cheap path: heuristics alone already say "queue", skip the API call.
  if (h.score >= SPAM_QUEUE_THRESHOLD) {
    return {
      score: h.score,
      reasons: h.reasons,
      shouldQueue: true,
      categories: ["heuristic"],
    };
  }

  const mod = await moderateText(text);
  if (mod.available && mod.flagged) {
    const score = Math.max(h.score, Math.min(1, mod.score ?? 0.7));
    return {
      score,
      reasons: [...h.reasons, ...mod.categories.map((c) => `mod:${c}`)],
      shouldQueue: true,
      categories: mod.categories,
      raw: mod.raw,
    };
  }

  return {
    score: h.score,
    reasons: h.reasons,
    shouldQueue: false,
    categories: [],
  };
}

// 9.7 — runs the board's user-configured auto-rules. Returns the first match
// or null. The action layer also runs `classifySpam`; rules are independent.
export type AutoRule = {
  pattern: string;
  flags?: string;
  action?: "queue" | "remove";
  note?: string;
};
export function matchAutoRule(text: string, rules: AutoRule[]): AutoRule | null {
  for (const r of rules) {
    try {
      const re = new RegExp(r.pattern, r.flags ?? "i");
      if (re.test(text)) return r;
    } catch {
      // Malformed regex configured by a mod — skip silently so a typo
      // can't break the whole queue.
    }
  }
  return null;
}
