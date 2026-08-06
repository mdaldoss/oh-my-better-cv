/**
 * Named, opt-in route guard for the small number of pages that are genuinely
 * account-scoped (`/onboarding`, `/profile`). Everything else — the editor, the
 * dashboard, the tailor page — stays usable signed out, which is the app's whole
 * local-first identity.
 *
 * Returns immediately during prerender: `nuxt generate` renders every page with
 * no session, and redirecting at build time would bake a wrong redirect into the
 * static HTML.
 */
export default defineNuxtRouteMiddleware(async (to) => {
  if (import.meta.server) return;

  const client = useSupabase();
  if (!client) return; // No backend configured: nothing to gate.

  const auth = useAuthStore();
  await auth.ready();

  if (!auth.isSignedIn) {
    const localePath = useLocalePath();
    return navigateTo(
      `${localePath("/")}?signin=1&next=${encodeURIComponent(to.fullPath)}`
    );
  }
});
