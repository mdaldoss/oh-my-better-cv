<template>
  <UiDialog v-model:open="open">
    <UiDialogTrigger v-if="!hideTrigger" as-child>
      <slot name="trigger">
        <UiButton :variant="variant" size="xs" class="h-8 gap-x-1">
          <span i-tabler:user-circle text-lg />
          <span class="hide-on-mobile text-base">{{ $t("auth.sign_in") }}</span>
        </UiButton>
      </slot>
    </UiDialogTrigger>

    <UiDialogContent class="sm:max-w-100">
      <UiDialogHeader>
        <UiDialogTitle>{{ $t("auth.dialog.title") }}</UiDialogTitle>
        <UiDialogDescription>{{ $t("auth.dialog.desc") }}</UiDialogDescription>
      </UiDialogHeader>

      <div v-if="sent" class="py-4 text-center text-sm">
        <span i-tabler:mail-check class="text-3xl text-primary" />
        <p class="mt-3">{{ $t("auth.dialog.sent", { email }) }}</p>
      </div>

      <div v-else class="space-y-4 pt-2">
        <form class="flex gap-x-2" @submit.prevent="sendMagicLink">
          <UiInput
            v-model="email"
            type="email"
            autocomplete="email"
            :placeholder="$t('auth.dialog.email')"
            required
          />
          <UiButton type="submit" class="shrink-0" :disabled="busy || !email.trim()">
            <span v-if="busy" i-tabler:loader-2 class="animate-spin" />
            <span v-else>{{ $t("auth.dialog.send") }}</span>
          </UiButton>
        </form>

        <div hstack>
          <UiSeparator flex-1 bg="primary/40" />
          <div px-5 text-xs text-muted-foreground>{{ $t("auth.dialog.or") }}</div>
          <UiSeparator flex-1 bg="primary/40" />
        </div>

        <div class="flex flex-col gap-2">
          <UiButton
            variant="outline"
            class="w-full gap-x-2"
            :disabled="busy"
            @click="oauth('github')"
          >
            <span i-tabler:brand-github text-base />
            {{ $t("auth.dialog.github") }}
          </UiButton>
          <UiButton
            variant="outline"
            class="w-full gap-x-2"
            :disabled="busy"
            @click="oauth('google')"
          >
            <span i-tabler:brand-google text-base />
            {{ $t("auth.dialog.google") }}
          </UiButton>
        </div>

        <p class="text-xs text-muted-foreground">{{ $t("auth.dialog.local_note") }}</p>
      </div>
    </UiDialogContent>
  </UiDialog>
</template>

<script lang="ts" setup>
import type { OAuthProvider } from "~/composables/stores/auth";
import type { ButtonVariants } from "~/components/ui/button";

const props = withDefaults(
  defineProps<{
    variant?: ButtonVariants["variant"];
    hideTrigger?: boolean;
    /** Where to land after signing in. Defaults to the current route. */
    next?: string;
  }>(),
  { variant: "ghost-secondary", hideTrigger: false, next: undefined }
);

const open = defineModel<boolean>("open", { default: false });

const auth = useAuthStore();
const toast = useToast();
const route = useRoute();

const email = ref("");
const busy = ref(false);
const sent = ref(false);

const target = computed(() => props.next ?? route.fullPath);

const sendMagicLink = async () => {
  if (!email.value.trim()) return;

  busy.value = true;

  try {
    await auth.signInWithOtp(email.value.trim(), target.value);
    sent.value = true;
    toast.magicLinkSent();
  } catch (error) {
    toast.authError(error instanceof Error ? error.message : "");
  } finally {
    busy.value = false;
  }
};

const oauth = async (provider: OAuthProvider) => {
  busy.value = true;

  try {
    // Redirects away from the page; nothing after this runs on success.
    await auth.signInWithOAuth(provider, target.value);
  } catch (error) {
    toast.authError(error instanceof Error ? error.message : "");
    busy.value = false;
  }
};

// Reset so reopening the dialog doesn't show a stale "check your inbox".
watch(open, (value) => {
  if (!value) sent.value = false;
});
</script>
