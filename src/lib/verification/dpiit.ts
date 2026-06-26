import { DPIIT_LOOKUP_URL } from "./config";

export type AutoCheckResult = {
  status: "passed" | "failed" | "pending" | "unavailable";
  ref?: string;
  note?: string;
};

// DPIIT (India) public lookup. Returns "unavailable" if no endpoint is
// configured — that triggers manual review in the calling action.
export async function checkDPIIT(recognitionNumber: string): Promise<AutoCheckResult> {
  if (!DPIIT_LOOKUP_URL || !recognitionNumber) {
    return { status: "unavailable", note: "DPIIT lookup not configured" };
  }
  try {
    const url = new URL(DPIIT_LOOKUP_URL);
    url.searchParams.set("number", recognitionNumber);
    const res = await fetch(url.toString(), {
      method: "GET",
      headers: { Accept: "application/json" },
      signal: AbortSignal.timeout(8_000),
    });
    if (!res.ok) {
      return { status: "failed", ref: recognitionNumber, note: `HTTP ${res.status}` };
    }
    const body = (await res.json().catch(() => null)) as { valid?: boolean } | null;
    if (!body) return { status: "unavailable", note: "Unparseable response" };
    return body.valid
      ? { status: "passed", ref: recognitionNumber }
      : { status: "failed", ref: recognitionNumber };
  } catch (e) {
    return { status: "unavailable", note: String(e) };
  }
}
