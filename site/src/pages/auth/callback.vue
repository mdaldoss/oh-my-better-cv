<template>
  <div class="flex-center min-h-screen">
    <span i-tabler:loader-2 class="animate-spin text-3xl text-primary" />
  </div>
</template>

<script lang="ts" setup>
// No header, no chrome — this page exists only to finish the redirect. It has to
// be prerendered (see nuxt.config.ts `nitro.prerender.routes`) since nothing in
// the app links to it. (The app has no layouts system — pages render directly
// under <NuxtPage> in app.vue — so there's no layout to opt out of here.)

const route = useRoute();
const router = useRouter();
const localePath = useLocalePath();

onMounted(async () => {
  const client = useSupabase();
  const next = typeof route.query.next === "string" ? route.query.next : "/dashboard";

  if (client && typeof route.query.code === "string") {
    // PKCE flow (magic link, most OAuth providers). The implicit `#access_token`
    // flow is already handled by `detectSessionInUrl` in the plugin.
    const { error } = await client.auth.exchangeCodeForSession(window.location.search);

    if (error) {
      useToast().authError(error.message);
      router.replace(localePath("/"));
      return;
    }
  }

  router.replace(next.startsWith("/") ? localePath(next) : localePath("/dashboard"));
});
</script>
