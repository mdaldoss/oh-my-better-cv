import type { ResumeStyles } from "~/composables/stores/style";
import type { ResumeRow } from "~/utils/supabase/database.types";
import type { DbResume } from "./db";

/**
 * Maps a `resumes` row to the app-facing `DbResume` shape.
 *
 * Pulled out as a standalone function (rather than a private method on
 * `SupabaseDbService`) specifically so it's unit-testable without touching
 * Supabase, localForage, or any Nuxt auto-import — this mapping is the one place
 * that could silently regress the numeric-id / epoch-string timestamp
 * compatibility the rest of the app depends on.
 */
export const mapRowToDbResume = (row: ResumeRow): DbResume => ({
  id: Number(row.client_id),
  name: row.name,
  markdown: row.markdown,
  css: row.css,
  styles: row.styles as unknown as ResumeStyles,
  created_at: String(row.client_created_at),
  updated_at: String(row.client_updated_at)
});
