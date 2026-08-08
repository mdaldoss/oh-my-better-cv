import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "~/utils/supabase/database.types";

export type Db = SupabaseClient<Database>;

/**
 * The Supabase client, or `undefined` when the app is running without a backend
 * (no `NUXT_PUBLIC_SUPABASE_URL`) or during prerender. Every caller must handle
 * the undefined case — that's the local-only mode, not an error.
 */
export const useSupabase = (): Db | undefined => {
  const nuxtApp = useNuxtApp();
  return nuxtApp.$supabase as Db | undefined;
};

/** Whether accounts and cloud sync are available in this deployment. */
export const isCloudEnabled = (): boolean => Boolean(useSupabase());
