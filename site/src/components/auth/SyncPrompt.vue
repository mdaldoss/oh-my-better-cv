<template>
  <UiDialog :open="open" @update:open="onOpenChange">
    <UiDialogContent class="sm:max-w-100">
      <UiDialogHeader>
        <UiDialogTitle>{{ $t("sync.prompt.title") }}</UiDialogTitle>
        <UiDialogDescription>
          {{ $t("sync.prompt.desc", { num: auth.pendingLocalSync }) }}
        </UiDialogDescription>
      </UiDialogHeader>

      <UiDialogFooter class="mt-2 gap-2">
        <UiButton variant="ghost" :disabled="busy" @click="skip">
          {{ $t("sync.prompt.skip") }}
        </UiButton>
        <UiButton :disabled="busy" @click="upload">
          <span v-if="busy" i-tabler:loader-2 class="animate-spin mr-1.5" />
          {{ $t("sync.prompt.upload") }}
        </UiButton>
      </UiDialogFooter>
    </UiDialogContent>
  </UiDialog>
</template>

<script lang="ts" setup>
const auth = useAuthStore();
const toast = useToast();
const busy = ref(false);

const open = computed(() => auth.pendingLocalSync > 0);

// Closing without a decision (e.g. Escape) counts as "not now" — don't nag again
// on every page load.
const onOpenChange = (next: boolean) => {
  if (!next) skip();
};

const skip = async () => {
  await auth.dismissLocalSync();
};

const upload = async () => {
  busy.value = true;

  try {
    const result = await pushLocalToCloud();

    if (result.failed) {
      toast.syncFailed();
    } else {
      toast.syncDone(result.pushed);
    }
  } finally {
    busy.value = false;
    await auth.dismissLocalSync();

    // Refresh whatever list is currently on screen (typically the dashboard).
    await refreshNuxtData("resume-list");
  }
};
</script>
