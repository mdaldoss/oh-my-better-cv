<template>
  <!-- Nothing to show when this deployment has no backend at all. -->
  <template v-if="auth.isEnabled">
    <UiDropdownMenu v-if="auth.isSignedIn">
      <UiDropdownMenuTrigger as-child>
        <UiButton
          variant="ghost-secondary"
          size="xs"
          class="h-8 gap-x-1"
          :aria-label="$t('auth.account')"
        >
          <span i-tabler:user-circle text-lg text-primary />
          <span class="hide-on-mobile text-base max-w-32 truncate">{{ auth.label }}</span>
        </UiButton>
      </UiDropdownMenuTrigger>

      <UiDropdownMenuContent class="min-w-44" align="end" :side-offset="0">
        <UiDropdownMenuLabel class="text-xs font-normal text-muted-foreground truncate">
          {{ auth.user?.email }}
        </UiDropdownMenuLabel>
        <UiDropdownMenuSeparator />

        <UiDropdownMenuItem :as="NuxtLink" :to="$nuxt.$localePath('/profile')">
          <span i-tabler:file-text class="text-base mr-1.5" />
          {{ $t("auth.menu.profile") }}
        </UiDropdownMenuItem>

        <UiDropdownMenuItem :as="NuxtLink" :to="$nuxt.$localePath('/dashboard')">
          <span i-ep:menu class="text-base mr-1.5" />
          {{ $t("dashboard.my_resumes") }}
        </UiDropdownMenuItem>

        <UiDropdownMenuItem :as="NuxtLink" :to="$nuxt.$localePath('/history')">
          <span i-tabler:history class="text-base mr-1.5" />
          {{ $t("auth.menu.history") }}
        </UiDropdownMenuItem>

        <UiDropdownMenuSeparator />

        <UiDropdownMenuItem @select="signOut">
          <span i-tabler:logout class="text-base mr-1.5" />
          {{ $t("auth.sign_out") }}
        </UiDropdownMenuItem>
      </UiDropdownMenuContent>
    </UiDropdownMenu>

    <AuthSignInDialog v-else />
  </template>
</template>

<script lang="ts" setup>
import { NuxtLink } from "#components";

const auth = useAuthStore();
const toast = useToast();

const signOut = async () => {
  try {
    await auth.signOut();
    toast.signedOut();
  } catch (error) {
    toast.authError(error instanceof Error ? error.message : "");
  }
};
</script>
