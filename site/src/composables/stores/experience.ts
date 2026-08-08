import { bankToMarkdown } from "~/utils/experience/serialize";
import {
  localExperienceRepo,
  supabaseExperienceRepo,
  type ExperienceRepo
} from "~/utils/experience/repo";
import {
  emptyProfile,
  type ExperienceBank,
  type ExperienceProfile
} from "~/utils/experience/types";

/**
 * The user's source of truth: everything they've ever done, from which each
 * tailored CV is assembled.
 *
 * Stores both the raw imported text and the structured bank extracted from it.
 * Generation reads `promptSource`, which prefers the bank but falls back to the
 * raw text — so a failed or skipped extraction degrades to exactly the behaviour
 * the app had before, rather than to a broken feature.
 */
export const useExperienceStore = defineStore("experience", () => {
  const profile = reactive<ExperienceProfile>(emptyProfile());
  const loaded = ref(false);
  const saving = ref(false);

  const _repo = (): ExperienceRepo =>
    useAuthStore().isSignedIn ? supabaseExperienceRepo : localExperienceRepo;

  const _apply = (next: ExperienceProfile) => Object.assign(profile, next);

  const load = async () => {
    loaded.value = false;

    const { data, error } = await _repo().load();

    if (error) {
      console.error("Load experience profile error:", error.message);
    } else if (data) {
      _apply(data);
    }

    loaded.value = true;
  };

  const _save = async (patch: Partial<ExperienceProfile>) => {
    saving.value = true;
    _apply({ ...toRaw(profile), ...patch });

    try {
      const { data, error } = await _repo().save(toRaw(profile));

      if (error) {
        console.error("Save experience profile error:", error.message);
        useToast().storageError(error.message);
        return false;
      }

      if (data) _apply(data);
      return true;
    } finally {
      saving.value = false;
    }
  };

  /** Store the imported CV text. Leaves any existing bank alone. */
  const saveRaw = (raw_markdown: string, name?: string) =>
    _save({ raw_markdown, ...(name !== undefined ? { name } : {}) });

  /** Store the structured bank, after the user has reviewed it. */
  const saveBank = (data: ExperienceBank, model?: string) =>
    _save({
      data,
      extraction_model: model ?? profile.extraction_model,
      extracted_at: new Date().toISOString()
    });

  const clear = async () => {
    const { error } = await _repo().clear();

    if (error) {
      useToast().storageError(error.message);
      return false;
    }

    _apply(emptyProfile());
    return true;
  };

  const hasContent = computed(() => profile.raw_markdown.trim().length > 0);
  const hasBank = computed(() => profile.data !== null);

  /**
   * What every downstream prompt consumes. A single string, so the analyze/tailor
   * call signatures are unchanged from the pre-bank version.
   */
  const promptSource = computed(() =>
    profile.data ? bankToMarkdown(profile.data) : profile.raw_markdown
  );

  /** Rough completeness signal for the onboarding UI. */
  const itemCount = computed(() => {
    const bank = profile.data;
    if (!bank) return 0;

    return (
      bank.experiences.length +
      bank.education.length +
      bank.projects.length +
      bank.skills.length +
      bank.languages.length +
      bank.certifications.length
    );
  });

  return {
    profile,
    loaded,
    saving,
    hasContent,
    hasBank,
    promptSource,
    itemCount,
    load,
    saveRaw,
    saveBank,
    clear
  };
});
