/**
 * Row types for the Supabase schema, mirroring
 * `supabase/migrations/0002_multi_user.sql`.
 *
 * Regenerate after any migration change:
 *
 *   supabase gen types typescript --local > site/src/utils/supabase/database.types.ts
 *
 * (This file is currently hand-maintained: it was written to match 0002 in an
 * environment without the Supabase CLI. Prefer the generated output once you can
 * run the command.)
 */

export type Json =
  | string
  | number
  | boolean
  | null
  | { [key: string]: Json | undefined }
  | Json[];

type Timestamps = {
  created_at: string;
  updated_at: string;
};

export type ProfileRow = Timestamps & {
  id: string;
  display_name: string | null;
  locale: string;
  plan: string;
  ai_daily_limit: number | null;
  ai_monthly_limit: number | null;
  onboarded_at: string | null;
};

export type ExperienceProfileRow = Timestamps & {
  id: string;
  user_id: string;
  name: string;
  raw_markdown: string;
  data: Json | null;
  is_primary: boolean;
  extraction_model: string | null;
  extracted_at: string | null;
};

export type ResumeRow = Timestamps & {
  id: string;
  user_id: string;
  client_id: number;
  name: string;
  markdown: string;
  css: string;
  styles: Json;
  client_created_at: number;
  client_updated_at: number;
  deleted_at: string | null;
};

export type JobPostRow = Timestamps & {
  id: string;
  user_id: string;
  title: string | null;
  company: string | null;
  url: string | null;
  raw_text: string;
};

export type TailorRunRow = {
  id: string;
  user_id: string;
  experience_profile_id: string | null;
  job_post_id: string | null;
  resume_id: string | null;
  parent_run_id: string | null;
  aggressiveness: number;
  instructions: string | null;
  analysis: Json | null;
  tailored_markdown: string | null;
  model: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  created_at: string;
};

export type CoverLetterRow = Timestamps & {
  id: string;
  user_id: string;
  job_post_id: string | null;
  tailor_run_id: string | null;
  hints: string | null;
  tone: string | null;
  markdown: string | null;
};

export type UserTemplateRow = Timestamps & {
  id: string;
  user_id: string;
  name: string;
  kind: "html" | "docx";
  html: string;
  css: string;
  styles: Json | null;
  placeholders: Json | null;
  source_path: string | null;
  preview_path: string | null;
};

export type AiUsageRow = {
  id: number;
  user_id: string;
  kind: string;
  model: string | null;
  tokens_in: number | null;
  tokens_out: number | null;
  ok: boolean;
  error: string | null;
  created_at: string;
};

/** Columns the database fills in for us on insert. */
type Generated = "id" | "created_at" | "updated_at";

type TableOf<Row, Optional extends keyof Row = never> = {
  Row: Row;
  Insert: Omit<Row, Generated | Optional> &
    Partial<Pick<Row, Extract<Generated | Optional, keyof Row>>>;
  Update: Partial<Row>;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      profiles: TableOf<
        ProfileRow,
        | "display_name"
        | "locale"
        | "plan"
        | "ai_daily_limit"
        | "ai_monthly_limit"
        | "onboarded_at"
      >;
      experience_profiles: TableOf<
        ExperienceProfileRow,
        | "name"
        | "raw_markdown"
        | "data"
        | "is_primary"
        | "extraction_model"
        | "extracted_at"
      >;
      resumes: TableOf<ResumeRow, "name" | "markdown" | "css" | "styles" | "deleted_at">;
      job_posts: TableOf<JobPostRow, "title" | "company" | "url" | "raw_text">;
      tailor_runs: TableOf<
        TailorRunRow,
        | "experience_profile_id"
        | "job_post_id"
        | "resume_id"
        | "parent_run_id"
        | "aggressiveness"
        | "instructions"
        | "analysis"
        | "tailored_markdown"
        | "model"
        | "tokens_in"
        | "tokens_out"
      >;
      cover_letters: TableOf<
        CoverLetterRow,
        "job_post_id" | "tailor_run_id" | "hints" | "tone" | "markdown"
      >;
      user_templates: TableOf<
        UserTemplateRow,
        | "name"
        | "html"
        | "css"
        | "styles"
        | "placeholders"
        | "source_path"
        | "preview_path"
      >;
      ai_usage: TableOf<
        AiUsageRow,
        "model" | "tokens_in" | "tokens_out" | "ok" | "error"
      >;
    };
    Views: Record<string, never>;
    Functions: {
      ai_quota_ok: {
        Args: { p_user_id: string };
        Returns: {
          allowed: boolean;
          reason: string;
          used_day: number;
          limit_day: number;
          used_month: number;
          limit_month: number;
        }[];
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};
