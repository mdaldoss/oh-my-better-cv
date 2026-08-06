import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "~/utils/supabase/database.types";

/**
 * Creates the Supabase client and boots the auth store.
 *
 * The `.client` suffix is load-bearing: `nuxt generate` prerenders every page with
 * SSR on, and `createClient` reaches for `localStorage` to restore the session. A
 * plugin without the suffix would run during prerender and fail the build.
 *
 * When the project isn't configured, this returns without providing anything and
 * the app stays in its original fully-local mode. A missing env var must never
 * take the site down for signed-out users.
 */
export default defineNuxtPlugin(async (nuxtApp) => {
  const { supabaseUrl, supabaseAnonKey } = useRuntimeConfig().public;

  if (!supabaseUrl || !supabaseAnonKey) return;

  // Dynamic import so anonymous visitors never download the SDK.
  const { createClient } = await import("@supabase/supabase-js");

  const client = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true,
      flowType: "pkce",
      storageKey: "ohmycv_auth"
    }
  });

  nuxtApp.provide("supabase", client);

  await useAuthStore().init(client as SupabaseClient<Database>);
});
