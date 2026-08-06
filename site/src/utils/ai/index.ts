import { useAiSettingsStore } from "~/composables/stores/aiSettings";
import {
  ANALYZE_SYSTEM,
  buildAnalyzeUser,
  TAILOR_SYSTEM,
  buildTailorUser,
  EXTRACT_SYSTEM,
  buildExtractUser
} from "./prompts";
import {
  asString,
  extractJson,
  normalizeAnalysis,
  normalizeBank,
  stripCodeFence
} from "./normalize";
import { AiError, AiQuotaError } from "./errors";
import type { ExperienceBank } from "~/utils/experience/types";
import type { AnalysisResult, CompletionRequest, TailorResult } from "./types";

export type { AnalysisResult, MatchedSkill, MissingSkill, TailorResult } from "./types";
export { AiError, AiQuotaError } from "./errors";

const ANTHROPIC_ENDPOINT = "https://api.anthropic.com/v1/messages";
const OPENROUTER_ENDPOINT = "https://openrouter.ai/api/v1/chat/completions";

type JsonObject = Record<string, unknown>;

type ChatMessage = { role: "user" | "assistant" | "system"; content: string };

class AiService {
  private get settings() {
    return useAiSettingsStore().settings;
  }

  /** Honest, structured assessment of the CV against a job description. */
  public async analyze(
    masterCv: string,
    jobDescription: string
  ): Promise<AnalysisResult> {
    const text = await this._complete({
      system: ANALYZE_SYSTEM,
      user: buildAnalyzeUser(masterCv, jobDescription),
      json: true,
      maxTokens: 2000,
      kind: "analyze"
    });

    return normalizeAnalysis(extractJson(text));
  }

  /** Produce a tailored CV (Markdown) highlighting the most relevant experience. */
  public async tailor(
    masterCv: string,
    jobDescription: string,
    analysis: AnalysisResult | null = null
  ): Promise<TailorResult> {
    const text = await this._complete({
      system: TAILOR_SYSTEM,
      user: buildTailorUser(masterCv, jobDescription, analysis),
      json: false,
      maxTokens: 4000,
      kind: "tailor"
    });

    const markdown = stripCodeFence(text);

    if (!markdown) throw new AiError("The AI returned an empty CV. Please try again.");

    return { markdown };
  }

  /**
   * Turn a complete, free-form CV into the structured experience bank.
   *
   * The result is always shown to the user for review before it is trusted —
   * `normalizeBank` guarantees a usable structure even from imperfect output, but
   * it cannot guarantee the content is right.
   */
  public async extractExperience(rawCv: string): Promise<ExperienceBank> {
    const text = await this._complete({
      system: EXTRACT_SYSTEM,
      user: buildExtractUser(rawCv),
      json: true,
      maxTokens: 8000,
      kind: "extract"
    });

    return normalizeBank(extractJson(text));
  }

  private async _complete(req: CompletionRequest): Promise<string> {
    const { provider } = this.settings;
    const mode = useAiSettingsStore().effectiveMode;

    if (mode === "cloud" || mode === "supabase") return this._supabase(req);
    if (provider === "anthropic") return this._anthropic(req);
    return this._openrouter(req);
  }

  private async _anthropic(req: CompletionRequest): Promise<string> {
    const s = this.settings;

    if (!s.anthropicKey)
      throw new AiError("Add your Anthropic API key in AI Settings first.");

    const messages: ChatMessage[] = [{ role: "user", content: req.user }];
    // Prefill an opening brace so the model is forced to emit a JSON object.
    if (req.json) messages.push({ role: "assistant", content: "{" });

    const res = await fetch(ANTHROPIC_ENDPOINT, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        "x-api-key": s.anthropicKey,
        "anthropic-version": "2023-06-01",
        // Required to call the API directly from a browser.
        "anthropic-dangerous-direct-browser-access": "true"
      },
      body: JSON.stringify({
        model: s.anthropicModel || "claude-sonnet-4-6",
        max_tokens: req.maxTokens,
        system: req.system,
        messages
      })
    });

    if (!res.ok) throw await this._httpError(res, "Anthropic");

    const data = await res.json();
    const blocks: Array<{ text?: string }> = Array.isArray(data?.content)
      ? data.content
      : [];
    const out = blocks.map((block) => block?.text ?? "").join("");

    // Re-attach the prefilled brace that the assistant continued from.
    return req.json ? `{${out}` : out;
  }

  private async _openrouter(req: CompletionRequest): Promise<string> {
    const s = this.settings;

    if (!s.openrouterKey)
      throw new AiError("Add your OpenRouter API key in AI Settings first.");

    const body: JsonObject = {
      model: s.openrouterModel || "openai/gpt-4o-mini",
      max_tokens: req.maxTokens,
      messages: [
        { role: "system", content: req.system },
        { role: "user", content: req.user }
      ]
    };

    if (req.json) body.response_format = { type: "json_object" };

    const headers: Record<string, string> = {
      "content-type": "application/json",
      authorization: `Bearer ${s.openrouterKey}`,
      "X-Title": "Oh My CV"
    };
    if (typeof location !== "undefined") headers["HTTP-Referer"] = location.origin;

    const res = await fetch(OPENROUTER_ENDPOINT, {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    });

    if (!res.ok) throw await this._httpError(res, "OpenRouter");

    const data = await res.json();
    return asString(data?.choices?.[0]?.message?.content);
  }

  /**
   * Call the Edge Function that holds the provider key server-side.
   *
   * Two ways in. When the user is signed in to the app's own Supabase project we
   * go through `functions.invoke`, which attaches their session JWT — that is what
   * lets the function attribute quota and refuse anonymous callers. The manual
   * fetch below it is the self-hosted path, where someone has pasted their own
   * project URL and anon key into AI Settings and there is no session.
   */
  private async _supabase(req: CompletionRequest): Promise<string> {
    const body = {
      action: "complete",
      kind: req.kind,
      provider: this.settings.provider,
      system: req.system,
      user: req.user,
      json: req.json,
      maxTokens: req.maxTokens
    };

    const client = useSupabase();

    if (client && useAuthStore().isSignedIn) {
      const { data, error } = await client.functions.invoke("cv-ai", { body });

      if (error) throw await this._invokeError(error);

      const message = asString((data as JsonObject | null)?.error);
      if (message) throw new AiError(message);

      return asString((data as JsonObject | null)?.text);
    }

    const s = this.settings;

    if (!s.supabaseUrl || !s.supabaseAnonKey)
      throw new AiError(
        "Sign in, or add a Supabase project URL and anon key in AI Settings."
      );

    const url = `${s.supabaseUrl.replace(/\/+$/, "")}/functions/v1/cv-ai`;

    const headers: Record<string, string> = {
      "content-type": "application/json",
      authorization: `Bearer ${s.supabaseAnonKey}`,
      apikey: s.supabaseAnonKey
    };
    if (s.accessCode) headers["x-access-code"] = s.accessCode;

    const res = await fetch(url, { method: "POST", headers, body: JSON.stringify(body) });

    if (!res.ok) throw await this._httpError(res, "Supabase");

    const data = await res.json();
    return asString(data?.text);
  }

  /** Unpack a FunctionsHttpError so the user sees the server's reason, not "non-2xx". */
  private async _invokeError(error: unknown): Promise<AiError> {
    const context = (error as { context?: Response })?.context;

    if (context instanceof Response) return this._httpError(context, "Supabase");

    return new AiError(
      error instanceof Error ? error.message : "The AI request failed. Please try again."
    );
  }

  private async _httpError(res: Response, label: string): Promise<AiError> {
    let detail = "";

    try {
      const json = await res.json();
      detail = asString(json?.error?.message) || JSON.stringify(json?.error ?? json);
    } catch {
      try {
        detail = await res.text();
      } catch {
        detail = "";
      }
    }

    if (res.status === 429)
      return new AiQuotaError(detail || "You've reached your AI usage limit for now.");

    if (res.status === 401 || res.status === 403)
      return new AiError(`${label}: authentication failed. Check your API key.`);

    return new AiError(`${label} request failed (${res.status}). ${detail}`.trim());
  }
}

export const aiService = new AiService();
