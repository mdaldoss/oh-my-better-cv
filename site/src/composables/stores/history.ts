import { tailorHistoryRepo } from "~/utils/history/repo";
import type { SaveTailorRunInput, TailorRun } from "~/utils/history/types";

/** History of AI-tailored CVs. Signed-in only — see TailorHistoryRepo. */
export const useHistoryStore = defineStore("history", () => {
  const runs = ref<TailorRun[]>([]);
  const loaded = ref(false);
  const loading = ref(false);

  const load = async () => {
    if (!useAuthStore().isSignedIn) {
      runs.value = [];
      loaded.value = true;
      return;
    }

    loading.value = true;

    const { data, error } = await tailorHistoryRepo.list();

    if (error) console.error("Load history error:", error.message);
    else runs.value = data ?? [];

    loaded.value = true;
    loading.value = false;
  };

  /** No-op when signed out — local-only users have nowhere to put this. */
  const saveRun = async (input: SaveTailorRunInput) => {
    if (!useAuthStore().isSignedIn) return;

    const { data, error } = await tailorHistoryRepo.save(input);

    if (error) {
      console.error("Save tailor run error:", error.message);
      return;
    }

    if (data) runs.value.unshift(data);
  };

  return { runs, loaded, loading, load, saveRun };
});
