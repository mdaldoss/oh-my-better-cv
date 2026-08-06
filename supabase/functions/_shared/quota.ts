import type { SupabaseClient } from "jsr:@supabase/supabase-js@2";

export class QuotaError extends Error {}

/** Per-request-kind token ceilings, enforced server-side regardless of what the client asks for. */
export const MAX_TOKENS: Record<string, number> = {
  analyze: 2000,
  tailor: 4000,
  extract: 8000,
  cover_letter: 3000,
  // Unlabeled/self-host requests: the old default.
  complete: 2000
};

export const clampMaxTokens = (kind: string | undefined, requested?: number): number => {
  const ceiling = MAX_TOKENS[kind ?? "complete"] ?? MAX_TOKENS.complete;
  if (!requested || requested <= 0) return ceiling;
  return Math.min(requested, ceiling);
};

/**
 * Throws a QuotaError (→ mapped to HTTP 429 by the caller) when the user has hit
 * their daily or monthly limit. Reads through `ai_quota_ok`, a `security definer`
 * SQL function (see supabase/migrations/0002_multi_user.sql) so the limits live
 * next to the schema instead of being duplicated here.
 */
export const assertQuota = async (
  admin: SupabaseClient,
  userId: string
): Promise<void> => {
  const { data, error } = await admin.rpc("ai_quota_ok", { p_user_id: userId }).single();

  if (error) throw new Error(`Quota check failed: ${error.message}`);

  const result = data as {
    allowed: boolean;
    reason: string;
    used_day: number;
    limit_day: number;
    used_month: number;
    limit_month: number;
  };

  if (!result.allowed) {
    const detail =
      result.reason === "monthly"
        ? `Monthly AI limit reached (${result.used_month}/${result.limit_month}).`
        : `Daily AI limit reached (${result.used_day}/${result.limit_day}). Try again tomorrow.`;

    throw new QuotaError(detail);
  }
};

/**
 * Records a call for quota accounting. Written with the service-role client
 * only — `ai_usage` has no insert policy for the anon/authenticated roles, so
 * this table can't be forged from the browser (see the migration).
 */
export const recordUsage = async (
  admin: SupabaseClient,
  params: {
    userId: string;
    kind: string;
    model?: string;
    tokensIn?: number;
    tokensOut?: number;
    ok: boolean;
    error?: string;
  }
): Promise<void> => {
  const { error } = await admin.from("ai_usage").insert({
    user_id: params.userId,
    kind: params.kind,
    model: params.model ?? null,
    tokens_in: params.tokensIn ?? null,
    tokens_out: params.tokensOut ?? null,
    ok: params.ok,
    error: params.error ?? null
  });

  // Usage logging must never take down a request that otherwise succeeded.
  if (error) console.error("Failed to record AI usage:", error.message);
};
