<template>
  <div id="profile-page">
    <SharedHeader />

    <div class="workspace max-w-330 w-full mx-auto" p="x-4 y-6">
      <div class="px-1 mb-5">
        <h1 class="flex items-center gap-2 text-3xl font-bold">
          <span i-tabler:user-star class="text-primary" />
          {{ $t("profile.title") }}
        </h1>
        <p class="mt-1 text-muted-foreground">{{ $t("profile.subtitle") }}</p>
      </div>

      <UiAlert v-if="aiSettings.loaded && !aiSettings.isConfigured" class="mb-5">
        <UiAlertTitle class="flex items-center gap-1.5">
          <span i-tabler:key class="text-primary" />
          {{ $t("tailor.not_configured.title") }}
        </UiAlertTitle>
        <UiAlertDescription
          class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
        >
          <span>{{ $t("tailor.not_configured.desc") }}</span>
          <AiSettingsDialog label variant="default" />
        </UiAlertDescription>
      </UiAlert>

      <!-- ============ Step 1: import ============ -->
      <section
        v-if="!experience.hasBank"
        class="rounded-lg border bg-card p-5 max-w-180 mx-auto"
      >
        <h2 class="mb-1 flex items-center gap-1.5 font-semibold">
          <span i-tabler:upload class="text-primary" />
          {{ $t("profile.import.title") }}
        </h2>
        <p class="mb-3 text-sm text-muted-foreground">{{ $t("profile.import.hint") }}</p>

        <textarea
          v-model="rawDraft"
          :placeholder="$t('profile.import.placeholder')"
          class="h-64 w-full resize-y rounded-md border border-input bg-background p-3 font-mono text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        />

        <div class="mt-3 flex flex-wrap gap-2">
          <UiButton size="sm" variant="outline" :disabled="extracting" @click="openMd">
            <span i-tabler:file-text mr-1.5 />
            {{ $t("profile.import.upload_text") }}
          </UiButton>
          <UiButton size="sm" variant="outline" :disabled="extracting" @click="openDocx">
            <span i-tabler:file-type-doc mr-1.5 />
            {{ $t("profile.import.upload_docx") }}
          </UiButton>
        </div>

        <UiAlert v-if="extractError" variant="destructive" class="mt-3">
          <UiAlertDescription>{{ extractError }}</UiAlertDescription>
        </UiAlert>

        <div class="mt-4 flex flex-wrap gap-2">
          <UiButton
            class="gap-x-1.5"
            :disabled="!rawDraft.trim() || extracting || !aiSettings.isConfigured"
            @click="extract"
          >
            <span v-if="extracting" i-tabler:loader-2 class="animate-spin" />
            <span v-else i-tabler:sparkles />
            {{ $t("profile.import.extract") }}
          </UiButton>
          <UiButton
            variant="ghost"
            :disabled="!rawDraft.trim() || extracting"
            @click="saveRawOnly"
          >
            {{ $t("profile.import.skip") }}
          </UiButton>
        </div>
        <p class="mt-2 text-xs text-muted-foreground">
          {{ $t("profile.import.review_note") }}
        </p>
      </section>

      <!-- ============ Step 2: structured review/edit ============ -->
      <template v-else>
        <UiAlert class="mb-5">
          <UiAlertDescription
            class="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between"
          >
            <span>{{ $t("profile.review.note") }}</span>
            <UiButton size="sm" variant="ghost" @click="startOver">
              {{ $t("profile.review.start_over") }}
            </UiButton>
          </UiAlertDescription>
        </UiAlert>

        <div class="grid gap-5 lg:grid-cols-2">
          <div class="space-y-5">
            <!-- Personal -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-3 font-semibold">{{ $t("profile.sections.personal") }}</h2>
              <div class="grid grid-cols-2 gap-2">
                <UiInput
                  v-model="bank.personal.name"
                  :placeholder="$t('profile.fields.name')"
                />
                <UiInput
                  v-model="bank.personal.headline"
                  :placeholder="$t('profile.fields.headline')"
                />
                <UiInput
                  v-model="bank.personal.email"
                  :placeholder="$t('profile.fields.email')"
                />
                <UiInput
                  v-model="bank.personal.phone"
                  :placeholder="$t('profile.fields.phone')"
                />
                <UiInput
                  v-model="bank.personal.location"
                  :placeholder="$t('profile.fields.location')"
                  class="col-span-2"
                />
              </div>

              <div class="mt-3 space-y-2">
                <div
                  v-for="link in bank.personal.links"
                  :key="link.id"
                  class="flex gap-2"
                >
                  <UiInput
                    v-model="link.label"
                    :placeholder="$t('profile.fields.link_label')"
                    class="w-32 shrink-0"
                  />
                  <UiInput v-model="link.url" placeholder="https://…" />
                  <UiButton
                    size="icon"
                    variant="ghost"
                    @click="removeItem(bank.personal.links, link.id)"
                  >
                    <span i-tabler:x />
                  </UiButton>
                </div>
                <UiButton
                  size="xs"
                  variant="outline"
                  @click="bank.personal.links.push({ id: newId(), label: '', url: '' })"
                >
                  <span i-tabler:plus mr-1 />{{ $t("profile.actions.add_link") }}
                </UiButton>
              </div>
            </section>

            <!-- Summary -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-2 font-semibold">{{ $t("profile.sections.summary") }}</h2>
              <textarea
                v-model="bank.summary"
                class="h-24 w-full resize-y rounded-md border border-input bg-background p-3 text-sm leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            </section>

            <!-- Skills -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-3 font-semibold">{{ $t("profile.sections.skills") }}</h2>
              <div v-for="group in bank.skills" :key="group.id" class="mb-2 flex gap-2">
                <UiInput
                  v-model="group.category"
                  :placeholder="$t('profile.fields.category')"
                  class="w-32 shrink-0"
                />
                <UiInput
                  :model-value="group.items.join(', ')"
                  @update:model-value="(v) => (group.items = csvToList(v as string))"
                  :placeholder="$t('profile.fields.skills_csv')"
                />
                <UiButton
                  size="icon"
                  variant="ghost"
                  @click="removeItem(bank.skills, group.id)"
                >
                  <span i-tabler:x />
                </UiButton>
              </div>
              <UiButton
                size="xs"
                variant="outline"
                @click="bank.skills.push({ id: newId(), category: '', items: [] })"
              >
                <span i-tabler:plus mr-1 />{{ $t("profile.actions.add_skill_group") }}
              </UiButton>
            </section>

            <!-- Languages -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-3 font-semibold">{{ $t("profile.sections.languages") }}</h2>
              <div v-for="lang in bank.languages" :key="lang.id" class="mb-2 flex gap-2">
                <UiInput
                  v-model="lang.language"
                  :placeholder="$t('profile.fields.language')"
                />
                <UiInput
                  v-model="lang.level"
                  :placeholder="$t('profile.fields.level')"
                  class="w-28 shrink-0"
                />
                <UiButton
                  size="icon"
                  variant="ghost"
                  @click="removeItem(bank.languages, lang.id)"
                >
                  <span i-tabler:x />
                </UiButton>
              </div>
              <UiButton
                size="xs"
                variant="outline"
                @click="bank.languages.push({ id: newId(), language: '', level: '' })"
              >
                <span i-tabler:plus mr-1 />{{ $t("profile.actions.add_language") }}
              </UiButton>
            </section>

            <!-- Certifications -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-3 font-semibold">
                {{ $t("profile.sections.certifications") }}
              </h2>
              <div
                v-for="cert in bank.certifications"
                :key="cert.id"
                class="mb-2 grid grid-cols-2 gap-2"
              >
                <UiInput v-model="cert.name" :placeholder="$t('profile.fields.name')" />
                <div class="flex gap-2">
                  <UiInput
                    v-model="cert.issuer"
                    :placeholder="$t('profile.fields.issuer')"
                  />
                  <UiButton
                    size="icon"
                    variant="ghost"
                    @click="removeItem(bank.certifications, cert.id)"
                  >
                    <span i-tabler:x />
                  </UiButton>
                </div>
              </div>
              <UiButton
                size="xs"
                variant="outline"
                @click="bank.certifications.push({ id: newId(), name: '' })"
              >
                <span i-tabler:plus mr-1 />{{ $t("profile.actions.add_certification") }}
              </UiButton>
            </section>
          </div>

          <div class="space-y-5">
            <!-- Experience -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-3 font-semibold">{{ $t("profile.sections.experience") }}</h2>
              <div
                v-for="item in bank.experiences"
                :key="item.id"
                class="mb-4 rounded-md border p-3 space-y-2"
              >
                <div class="flex items-start justify-between gap-2">
                  <label class="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <input
                      v-model="item.include_by_default"
                      type="checkbox"
                      class="accent-primary"
                    />
                    {{ $t("profile.fields.include") }}
                  </label>
                  <UiButton
                    size="icon"
                    variant="ghost"
                    @click="removeItem(bank.experiences, item.id)"
                  >
                    <span i-tabler:trash />
                  </UiButton>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <UiInput v-model="item.role" :placeholder="$t('profile.fields.role')" />
                  <UiInput
                    v-model="item.organization"
                    :placeholder="$t('profile.fields.organization')"
                  />
                  <UiInput
                    v-model="item.location"
                    :placeholder="$t('profile.fields.location')"
                  />
                  <div class="flex gap-2">
                    <UiInput
                      v-model="item.dates.start"
                      placeholder="2021-01"
                      class="w-24"
                    />
                    <UiInput
                      :model-value="item.dates.end ?? ''"
                      @update:model-value="(v) => (item.dates.end = (v as string) || null)"
                      :disabled="item.dates.current"
                      placeholder="2023-06"
                      class="w-24"
                    />
                    <label
                      class="flex items-center gap-1 text-xs text-muted-foreground shrink-0"
                    >
                      <input
                        v-model="item.dates.current"
                        type="checkbox"
                        class="accent-primary"
                      />
                      {{ $t("profile.fields.current") }}
                    </label>
                  </div>
                </div>
                <textarea
                  :value="item.bullets.map((b) => b.text).join('\n')"
                  @change="
                    (e) => setBullets(item, (e.target as HTMLTextAreaElement).value)
                  "
                  :placeholder="$t('profile.fields.bullets_placeholder')"
                  class="h-24 w-full resize-y rounded-md border border-input bg-background p-2 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
              <UiButton size="xs" variant="outline" @click="addExperience">
                <span i-tabler:plus mr-1 />{{ $t("profile.actions.add_experience") }}
              </UiButton>
            </section>

            <!-- Education -->
            <section class="rounded-lg border bg-card p-4">
              <h2 class="mb-3 font-semibold">{{ $t("profile.sections.education") }}</h2>
              <div
                v-for="item in bank.education"
                :key="item.id"
                class="mb-3 rounded-md border p-3 space-y-2"
              >
                <div class="flex justify-end">
                  <UiButton
                    size="icon"
                    variant="ghost"
                    @click="removeItem(bank.education, item.id)"
                  >
                    <span i-tabler:trash />
                  </UiButton>
                </div>
                <div class="grid grid-cols-2 gap-2">
                  <UiInput
                    v-model="item.degree"
                    :placeholder="$t('profile.fields.degree')"
                  />
                  <UiInput
                    v-model="item.institution"
                    :placeholder="$t('profile.fields.institution')"
                  />
                  <UiInput v-model="item.dates.start" placeholder="2015" class="w-24" />
                  <UiInput
                    :model-value="item.dates.end ?? ''"
                    @update:model-value="(v) => (item.dates.end = (v as string) || null)"
                    placeholder="2019"
                    class="w-24"
                  />
                </div>
              </div>
              <UiButton
                size="xs"
                variant="outline"
                @click="
                  bank.education.push({
                    id: newId(),
                    degree: '',
                    institution: '',
                    dates: { start: '', end: null },
                    details: []
                  })
                "
              >
                <span i-tabler:plus mr-1 />{{ $t("profile.actions.add_education") }}
              </UiButton>
            </section>

            <!-- Extras: catch-all, never silently dropped by extraction -->
            <section v-if="bank.extras.length" class="rounded-lg border bg-card p-4">
              <h2 class="mb-1 font-semibold">{{ $t("profile.sections.extras") }}</h2>
              <p class="mb-3 text-xs text-muted-foreground">
                {{ $t("profile.extras_hint") }}
              </p>
              <div v-for="extra in bank.extras" :key="extra.id" class="mb-3 space-y-1">
                <UiInput
                  v-model="extra.heading"
                  :placeholder="$t('profile.fields.heading')"
                />
                <textarea
                  v-model="extra.markdown"
                  class="h-20 w-full resize-y rounded-md border border-input bg-background p-2 text-xs leading-relaxed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
              </div>
            </section>
          </div>
        </div>

        <div class="mt-5 flex justify-end gap-2">
          <UiButton :as="NuxtLink" :to="localePath('/tailor')" variant="ghost">
            {{ $t("profile.actions.cancel") }}
          </UiButton>
          <UiButton class="gap-x-1.5" :disabled="saving" @click="save">
            <span v-if="saving" i-tabler:loader-2 class="animate-spin" />
            <span v-else i-ic:baseline-save />
            {{ $t("profile.actions.save") }}
          </UiButton>
        </div>
      </template>
    </div>
  </div>
</template>

<script lang="ts" setup>
import { NuxtLink } from "#components";
import { useFileDialog, readFile } from "@renovamen/utils";
import { aiService, AiError } from "~/utils/ai";
import { extractTextFromDocx } from "~/utils/docx";
import {
  emptyBank,
  type ExperienceBank,
  type ExperienceItem
} from "~/utils/experience/types";

const localePath = useLocalePath();
const toast = useToast();

const aiSettings = useAiSettingsStore();
const experience = useExperienceStore();

const rawDraft = ref("");
const extracting = ref(false);
const extractError = ref("");
const saving = ref(false);

// A working copy the editors mutate directly; only committed to the store on Save.
const bank = reactive<ExperienceBank>(emptyBank());

onMounted(async () => {
  await Promise.all([aiSettings.load(), experience.load()]);
  rawDraft.value = experience.profile.raw_markdown;
  if (experience.profile.data) Object.assign(bank, experience.profile.data);
});

watch(
  () => experience.profile.data,
  (data) => {
    if (data) Object.assign(bank, data);
  }
);

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `id-${Math.random().toString(36).slice(2)}`;

const removeItem = <T extends { id: string }>(list: T[], id: string) => {
  const index = list.findIndex((item) => item.id === id);
  if (index !== -1) list.splice(index, 1);
};

const csvToList = (value: string) =>
  value
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);

const setBullets = (item: ExperienceItem, text: string) => {
  item.bullets = text
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => ({ id: newId(), text: line, tags: [] }));
};

const addExperience = () => {
  bank.experiences.unshift({
    id: newId(),
    role: "",
    organization: "",
    dates: { start: "", end: null },
    bullets: [],
    tech: [],
    include_by_default: true
  });
};

// --- Import ---
const { open: openMd, onChange: onMdChange } = useFileDialog(".md,.markdown,.txt");

onMdChange(async (file) => {
  rawDraft.value = await readFile(file);
});

const openDocx = () => {
  const input = document.createElement("input");
  input.type = "file";
  input.accept = ".docx";
  input.onchange = async () => {
    const file = input.files?.[0];
    if (!file) return;

    try {
      rawDraft.value = await extractTextFromDocx(file);
    } catch (e) {
      extractError.value = e instanceof Error ? e.message : String(e);
    }
  };
  input.click();
};

const extract = async () => {
  if (!rawDraft.value.trim()) return;

  extracting.value = true;
  extractError.value = "";

  try {
    await experience.saveRaw(rawDraft.value);
    const result = await aiService.extractExperience(rawDraft.value);
    Object.assign(bank, result);
    await experience.saveBank(result);
    toast.profileSaved();
  } catch (e) {
    extractError.value =
      e instanceof AiError || e instanceof Error ? e.message : String(e);
  } finally {
    extracting.value = false;
  }
};

const saveRawOnly = async () => {
  await experience.saveRaw(rawDraft.value);
  toast.profileSaved();
};

const startOver = async () => {
  await experience.clear();
  Object.assign(bank, emptyBank());
  rawDraft.value = "";
};

const save = async () => {
  saving.value = true;

  try {
    await experience.saveBank(toRaw(bank));
    toast.profileSaved();
  } finally {
    saving.value = false;
  }
};
</script>
