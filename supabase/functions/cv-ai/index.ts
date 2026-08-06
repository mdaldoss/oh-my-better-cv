// Oh My CV — AI proxy Edge Function.
//
// Holds the AI provider key server-side so it never ships to the browser.
// Two ways in:
//
//   1. Authenticated (default). The caller sends their Supabase session JWT as a
//      Bearer token; the function resolves the user, enforces a per-user daily
//      and monthly quota, and logs usage — all against the schema in
//      supabase/migrations/0002_multi_user.sql. The provider is chosen by the
//      operator (AI_PROVIDER secret), never by the client.
//   2. Self-hosted / access-code (opt-in). Set ALLOW_ACCESS_CODE=true and
//      APP_ACCESS_CODE=<secret>; a caller presenting a matching `x-access-code`
//      header skips auth and quota entirely. This is for forks running without
//      Supabase Auth wired up, not for the hosted deployment.
//
// Deploy:
//   supabase functions deploy cv-ai
//
// Do NOT deploy with --no-verify-jwt: that disables the platform's own JWT check
// and turns this into an open, unauthenticated LLM proxy billed to the operator.
//
// Secrets:
//   supabase secrets set ANTHROPIC_API_KEY=...   # if AI_PROVIDER=anthropic (default)
//   supabase secrets set OPENROUTER_API_KEY=...  # if AI_PROVIDER=openrouter
//   supabase secrets set AI_PROVIDER=anthropic
//   supabase secrets set ALLOWED_ORIGINS=https://your-domain,http://localhost:8080
//   supabase secrets set ALLOW_ACCESS_CODE=true APP_ACCESS_CODE=...   # optional, self-host only
//
// SUPABASE_URL, SUPABASE_ANON_KEY and SUPABASE_SERVICE_ROLE_KEY are injected by
// the platform automatically — do not set them yourself.

import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "jsr:@supabase/supabase-js@2";
import { buildCorsHeaders } from "../_shared/cors.ts";
import { assertQuota, clampMaxTokens, recordUsage, QuotaError } from "../_shared/quota.ts";

type Provider = "anthropic" | "openrouter";
type Kind = "analyze" | "tailor" | "extract" | "cover_letter" | "complete";

type CompleteBody = {
  action: "complete";
  kind?: Kind;
  system: string;
  user: string;
  json?: boolean;
  maxTokens?: number;
  // Only honoured on the unauthenticated access-code path — see callProvider().
  provider?: Provider;
  model?: string;
};

type ProviderResult = { text: string; tokensIn?: number; tokensOut?: number };

const jsonResponse = (body: unknown, status: number, cors: HeadersInit) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...cors, "content-type": "application/json" }
  });

const callAnthropic = async (
  b: CompleteBody,
  maxTokens: number,
  model: string
): Promise<ProviderResult> => {
  const key = Deno.env.get("ANTHROPIC_API_KEY");
  if (!key) throw new Error("ANTHROPIC_API_KEY is not configured on the server.");

  const messages: Array<{ role: string; content: string }> = [
    { role: "user", content: b.user }
  ];
  if (b.json) messages.push({ role: "assistant", content: "{" });

  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01"
    },
    body: JSON.stringify({
      model: model || "claude-sonnet-4-6",
      max_tokens: maxTokens,
      system: b.system,
      messages
    })
  });

  if (!res.ok) throw new Error(`Anthropic ${res.status}: ${await res.text()}`);

  const data = await res.json();
  const out = (data?.content ?? []).map((c: { text?: string }) => c?.text ?? "").join("");

  return {
    text: b.json ? `{${out}` : out,
    tokensIn: data?.usage?.input_tokens,
    tokensOut: data?.usage?.output_tokens
  };
};

const callOpenRouter = async (
  b: CompleteBody,
  maxTokens: number,
  model: string
): Promise<ProviderResult> => {
  const key = Deno.env.get("OPENROUTER_API_KEY");
  if (!key) throw new Error("OPENROUTER_API_KEY is not configured on the server.");

  const body: Record<string, unknown> = {
    model: model || "openai/gpt-4o-mini",
    max_tokens: maxTokens,
    messages: [
      { role: "system", content: b.system },
      { role: "user", content: b.user }
    ]
  };
  if (b.json) body.response_format = { type: "json_object" };

  const res = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      authorization: `Bearer ${key}`,
      "X-Title": "Oh My CV"
    },
    body: JSON.stringify(body)
  });

  if (!res.ok) throw new Error(`OpenRouter ${res.status}: ${await res.text()}`);

  const data = await res.json();

  return {
    text: data?.choices?.[0]?.message?.content ?? "",
    tokensIn: data?.usage?.prompt_tokens,
    tokensOut: data?.usage?.completion_tokens
  };
};

/**
 * Dispatch to a provider.
 *
 * `trustClientProvider` is only true on the access-code (self-host, unauthenticated)
 * path. For every authenticated request the provider is the operator's choice via
 * AI_PROVIDER — a signed-in user cannot pick a different, possibly more expensive,
 * provider than the one the operator pays for.
 */
const callProvider = (
  b: CompleteBody,
  maxTokens: number,
  trustClientProvider: boolean
): Promise<ProviderResult> => {
  const provider: Provider = trustClientProvider
    ? (b.provider ?? "anthropic")
    : ((Deno.env.get("AI_PROVIDER") as Provider | undefined) ?? "anthropic");

  const model = trustClientProvider ? (b.model ?? "") : "";

  return provider === "openrouter"
    ? callOpenRouter(b, maxTokens, model)
    : callAnthropic(b, maxTokens, model);
};

Deno.serve(async (req: Request) => {
  const cors = buildCorsHeaders(req);

  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST")
    return jsonResponse({ error: { message: "Method not allowed" } }, 405, cors);

  let body: CompleteBody;
  try {
    body = await req.json();
  } catch {
    return jsonResponse({ error: { message: "Invalid JSON body" } }, 400, cors);
  }

  if (body.action !== "complete")
    return jsonResponse({ error: { message: `Unknown action: ${body.action}` } }, 400, cors);

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const serviceRoleKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY")!;

  // --- Self-hosted access-code path: opt-in, unauthenticated, no quota. ---
  const allowAccessCode = Deno.env.get("ALLOW_ACCESS_CODE") === "true";
  const expectedAccessCode = Deno.env.get("APP_ACCESS_CODE");

  if (allowAccessCode && expectedAccessCode) {
    if (req.headers.get("x-access-code") !== expectedAccessCode)
      return jsonResponse({ error: { message: "Invalid access code" } }, 403, cors);

    try {
      const maxTokens = clampMaxTokens(body.kind, body.maxTokens);
      const { text } = await callProvider(body, maxTokens, /* trustClientProvider */ true);
      return jsonResponse({ text }, 200, cors);
    } catch (e) {
      return jsonResponse(
        { error: { message: e instanceof Error ? e.message : String(e) } },
        502,
        cors
      );
    }
  }

  // --- Authenticated path (default). ---
  const authHeader = req.headers.get("authorization");
  if (!authHeader)
    return jsonResponse({ error: { message: "Not signed in." } }, 401, cors);

  const asUser = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } }
  });

  const {
    data: { user },
    error: authError
  } = await asUser.auth.getUser();

  if (authError || !user)
    return jsonResponse({ error: { message: "Not signed in." } }, 401, cors);

  const admin = createClient(supabaseUrl, serviceRoleKey);

  try {
    await assertQuota(admin, user.id);
  } catch (e) {
    if (e instanceof QuotaError)
      return jsonResponse({ error: { message: e.message } }, 429, cors);
    throw e;
  }

  const maxTokens = clampMaxTokens(body.kind, body.maxTokens);
  const kind = body.kind ?? "complete";

  try {
    const result = await callProvider(body, maxTokens, /* trustClientProvider */ false);

    await recordUsage(admin, {
      userId: user.id,
      kind,
      model: Deno.env.get("AI_PROVIDER") ?? "anthropic",
      tokensIn: result.tokensIn,
      tokensOut: result.tokensOut,
      ok: true
    });

    return jsonResponse({ text: result.text }, 200, cors);
  } catch (e) {
    const message = e instanceof Error ? e.message : String(e);

    await recordUsage(admin, { userId: user.id, kind, ok: false, error: message });

    return jsonResponse({ error: { message } }, 502, cors);
  }
});
