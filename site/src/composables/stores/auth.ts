import type { Session, SupabaseClient, User } from "@supabase/supabase-js";
import type { Database, ProfileRow } from "~/utils/supabase/database.types";

export type AuthStatus = "disabled" | "loading" | "signed-in" | "signed-out";

export type OAuthProvider = "github" | "google";

/** Where to send the user back to after the auth provider redirects. */
const callbackUrl = (next?: string) => {
  const url = new URL("/auth/callback", window.location.origin);
  if (next) url.searchParams.set("next", next);
  return url.toString();
};

export const useAuthStore = defineStore("auth", () => {
  const client = shallowRef<SupabaseClient<Database> | null>(null);
  const user = ref<User | null>(null);
  const session = ref<Session | null>(null);
  const profile = ref<ProfileRow | null>(null);
  const status = ref<AuthStatus>("disabled");

  /**
   * Resolves once the initial session lookup has finished. Route middleware awaits
   * `ready()` so a signed-in user isn't bounced to the landing page on a cold load,
   * before `getSession()` has come back.
   *
   * This is a plain closure variable, not a ref: a Promise is not serializable by
   * devalue, and a Pinia setup store tries to serialize every ref/reactive it
   * returns into the SSR payload. Returning a *function* from the store instead
   * makes Pinia treat it as an action, which is never serialized — only the
   * promise it resolves matters, not the promise object itself.
   */
  let resolveReady: () => void;
  const readyPromise = new Promise<void>((resolve) => {
    resolveReady = resolve;
  });
  const ready = () => readyPromise;

  const isSignedIn = computed(() => status.value === "signed-in");
  const isEnabled = computed(() => status.value !== "disabled");

  /** Set when a fresh sign-in finds local resumes that aren't in the cloud yet. */
  const pendingLocalSync = ref(0);

  const _loadProfile = async () => {
    if (!client.value || !user.value) {
      profile.value = null;
      return;
    }

    const { data, error } = await client.value
      .from("profiles")
      .select("*")
      .eq("id", user.value.id)
      .maybeSingle();

    if (error) {
      console.error("Load profile error:", error.message);
      return;
    }

    profile.value = data;
  };

  /**
   * Everything that has to happen when the session changes lives here, so there is
   * exactly one place that decides which storage backend is active.
   */
  const _applySession = async (next: Session | null, event?: string) => {
    session.value = next;
    user.value = next?.user ?? null;
    status.value = next ? "signed-in" : "signed-out";

    storageService.setService(next ? "supabase" : "localForage");

    await Promise.all([_loadProfile(), useExperienceStore().load()]);

    // Only offer to upload local work on a genuine sign-in, not on every token
    // refresh or tab focus.
    if (next && event === "SIGNED_IN") {
      pendingLocalSync.value = (await shouldOfferLocalSync(next.user.id))
        ? await countLocalResumes()
        : 0;
    } else if (!next) {
      pendingLocalSync.value = 0;
    }
  };

  const init = async (supabase: SupabaseClient<Database>) => {
    client.value = supabase;
    status.value = "loading";

    try {
      const { data } = await supabase.auth.getSession();
      await _applySession(data.session);
    } catch (error) {
      console.error("Auth init error:", error);
      status.value = "signed-out";
    } finally {
      resolveReady();
    }

    supabase.auth.onAuthStateChange((event, next) => {
      // Fire-and-forget: the callback must stay synchronous for the SDK.
      void _applySession(next, event);
    });
  };

  const signInWithOtp = async (email: string, next?: string) => {
    if (!client.value) throw new Error("Sign-in is not available.");

    const { error } = await client.value.auth.signInWithOtp({
      email,
      options: { emailRedirectTo: callbackUrl(next) }
    });

    if (error) throw error;
  };

  const signInWithOAuth = async (provider: OAuthProvider, next?: string) => {
    if (!client.value) throw new Error("Sign-in is not available.");

    const { error } = await client.value.auth.signInWithOAuth({
      provider,
      options: { redirectTo: callbackUrl(next) }
    });

    if (error) throw error;
  };

  const signOut = async () => {
    if (!client.value) return;

    const { error } = await client.value.auth.signOut();
    if (error) throw error;
  };

  const updateProfile = async (patch: Partial<ProfileRow>) => {
    if (!client.value || !user.value) return;

    const { data, error } = await client.value
      .from("profiles")
      .update(patch)
      .eq("id", user.value.id)
      .select()
      .maybeSingle();

    if (error) {
      console.error("Update profile error:", error.message);
      return;
    }

    if (data) profile.value = data;
  };

  const dismissLocalSync = async () => {
    if (user.value) await markLocalSyncOffered(user.value.id);
    pendingLocalSync.value = 0;
  };

  /** Display label for the account menu. */
  const label = computed(() => profile.value?.display_name || user.value?.email || "");

  return {
    user,
    session,
    profile,
    status,
    ready,
    isSignedIn,
    isEnabled,
    label,
    pendingLocalSync,
    init,
    signInWithOtp,
    signInWithOAuth,
    signOut,
    updateProfile,
    dismissLocalSync
  };
});
