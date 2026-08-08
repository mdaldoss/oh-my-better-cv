import type { DbServiceResponse } from "~/utils/storage/db";
import type { SaveTailorRunInput, TailorRun } from "./types";

const ok = <T>(data: T) => ({ data, error: null }) as const;
const fail = (message: string) => ({ data: null, error: { message } }) as const;

const SNIPPET_LENGTH = 140;

const snippet = (text: string) => {
  const oneLine = text.trim().replace(/\s+/g, " ");
  return oneLine.length > SNIPPET_LENGTH
    ? `${oneLine.slice(0, SNIPPET_LENGTH)}…`
    : oneLine;
};

type RunRow = {
  id: string;
  analysis: { score?: number } | null;
  tailored_markdown: string | null;
  created_at: string;
  job_posts: { raw_text: string } | null;
};

const fromRow = (row: RunRow): TailorRun => ({
  id: row.id,
  jobSnippet: snippet(row.job_posts?.raw_text ?? ""),
  score: typeof row.analysis?.score === "number" ? row.analysis.score : null,
  tailoredMarkdown: row.tailored_markdown ?? "",
  createdAt: row.created_at
});

/**
 * History only exists in the cloud — there's nothing to fall back to locally, so
 * unlike `SupabaseDbService` there's no offline cache and no local counterpart.
 * Callers are expected to check `useAuthStore().isSignedIn` first.
 */
export class TailorHistoryRepo {
  public async list(): DbServiceResponse<TailorRun[]> {
    const client = useSupabase();
    const { user } = useAuthStore();

    if (!client || !user) return fail("You are not signed in.");

    const { data, error } = await client
      .from("tailor_runs")
      .select("id, analysis, tailored_markdown, created_at, job_posts(raw_text)")
      .eq("user_id", user.id)
      .not("tailored_markdown", "is", null)
      .order("created_at", { ascending: false });

    if (error) return fail(error.message);

    return ok((data as unknown as RunRow[]).map(fromRow));
  }

  public async save(input: SaveTailorRunInput): DbServiceResponse<TailorRun> {
    const client = useSupabase();
    const { user } = useAuthStore();

    if (!client || !user) return fail("You are not signed in.");

    const { data: jobPost, error: jobError } = await client
      .from("job_posts")
      .insert({ user_id: user.id, raw_text: input.jobDescription })
      .select("id")
      .single();

    if (jobError) return fail(jobError.message);

    const { data: run, error: runError } = await client
      .from("tailor_runs")
      .insert({
        user_id: user.id,
        job_post_id: jobPost.id,
        analysis: input.score !== null ? { score: input.score } : null,
        tailored_markdown: input.tailoredMarkdown
      })
      .select("id, analysis, tailored_markdown, created_at, job_posts(raw_text)")
      .single();

    if (runError) return fail(runError.message);

    return ok(fromRow(run as unknown as RunRow));
  }
}

export const tailorHistoryRepo = new TailorHistoryRepo();
