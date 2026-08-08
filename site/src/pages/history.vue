<template>
  <div class="flex flex-col min-h-screen">
    <SharedHeader />

    <div class="workspace max-w-330 w-full mx-auto flex-1" p="x-4 y-6">
      <div class="px-1 mb-5">
        <h1 class="flex items-center gap-2 text-3xl font-bold">
          <span i-tabler:history class="text-primary" />
          {{ $t("history.title") }}
        </h1>
        <p class="mt-1 text-muted-foreground">{{ $t("history.subtitle") }}</p>
      </div>

      <div v-if="!history.loaded || history.loading" class="flex-center py-24">
        <span i-tabler:loader-2 class="animate-spin text-2xl text-primary" />
      </div>

      <div
        v-else-if="!history.runs.length"
        class="rounded-lg border border-dashed p-10 text-center text-muted-foreground"
      >
        <span i-tabler:report-analytics class="text-4xl" />
        <p class="mt-3 text-sm">{{ $t("history.empty") }}</p>
        <UiButton :as="NuxtLink" :to="localePath('/tailor')" size="sm" class="mt-4">
          {{ $t("tailor.nav") }}
        </UiButton>
      </div>

      <div v-else class="space-y-3">
        <div
          v-for="run in history.runs"
          :key="run.id"
          class="rounded-lg border bg-card p-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between"
        >
          <div class="min-w-0 flex-1">
            <div class="flex items-center gap-2">
              <span
                v-if="run.score !== null"
                class="shrink-0 rounded-full px-2 py-0.5 text-xs font-medium"
                :class="scoreClass(run.score)"
              >
                {{ run.score }}
              </span>
              <time class="text-xs text-muted-foreground">
                {{ formatDate(run.createdAt) }}
              </time>
            </div>
            <p class="mt-1 text-sm text-foreground/90 line-clamp-2">
              {{ run.jobSnippet }}
            </p>
          </div>

          <div class="flex shrink-0 gap-1.5">
            <UiButton size="xs" variant="outline" @click="copyRun(run)">
              <span i-tabler:copy mr-1 />
              {{ $t("tailor.result.copy") }}
            </UiButton>
            <UiButton size="xs" variant="outline" @click="downloadRun(run)">
              <span i-tabler:download mr-1 />
              {{ $t("tailor.result.download") }}
            </UiButton>
            <UiButton size="xs" @click="openInEditor(run)">
              <span i-tabler:edit mr-1 />
              {{ $t("tailor.result.edit") }}
            </UiButton>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { downloadFile } from "@renovamen/utils";
import { NuxtLink } from "#components";
import type { TailorRun } from "~/utils/history/types";

definePageMeta({ middleware: "auth" });

const { locale, t } = useI18n();
const router = useRouter();
const localePath = useLocalePath();
const toast = useToast();
const { TEMPLATES } = useConstant();

const history = useHistoryStore();
const experience = useExperienceStore();

onMounted(() => history.load());

const formatDate = (iso: string) =>
  new Date(iso).toLocaleString(locale.value, {
    dateStyle: "medium",
    timeStyle: "short"
  });

const scoreClass = (score: number) => {
  if (score >= 75) return "bg-green-500/15 text-green-600 dark:text-green-400";
  if (score >= 50) return "bg-amber-500/15 text-amber-600 dark:text-amber-400";
  return "bg-red-500/15 text-red-600 dark:text-red-400";
};

const copyRun = async (run: TailorRun) => {
  try {
    await navigator.clipboard.writeText(run.tailoredMarkdown);
    toast.copied();
  } catch {
    toast.aiError(t("notification.ai.copy_failed"));
  }
};

const downloadRun = (run: TailorRun) => {
  const base = (experience.profile.name || "tailored-cv").trim().replace(/\s+/g, "_");
  downloadFile(`${base}_tailored.md`, run.tailoredMarkdown);
};

const openInEditor = async (run: TailorRun) => {
  const swiss = TEMPLATES.get("swiss")!;
  const data = await storageService.createResume({
    name: `${experience.profile.name || "CV"} — Tailored`,
    markdown: run.tailoredMarkdown,
    css: swiss.css,
    styles: swiss.styles
  });

  if (data) router.push(localePath(`/editor/${data.id}`));
};
</script>
