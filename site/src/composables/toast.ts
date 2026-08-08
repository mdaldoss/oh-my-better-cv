import { toast } from "vue-sonner";
import type { ChangedCase } from "@ohmycv/case-police";

export const useToast = () => {
  const {
    $i18n: { t }
  } = useNuxtApp();

  const save = () => {
    toast.success(t("notification.save"));
  };

  const onSwitch = (msg: string) => {
    toast.info(t("notification.switch", { msg }));
  };

  const onDelete = (msg: string) => {
    toast.error(t("notification.delete", { msg }));
  };

  const onNew = () => {
    toast.success(t("notification.new"));
  };

  const duplicate = (msg: string) => {
    toast.success(
      t("notification.duplicate", {
        old: msg,
        new: msg + " Copy"
      })
    );
  };

  const correct = (msg?: ChangedCase[]) => {
    if (msg?.length) {
      const groups = msg.reduce<Record<string, number>>((acc, { from, to }) => {
        const key = `${from} → ${to}`;
        acc[key] = (acc[key] ?? 0) + 1;
        return acc;
      }, {});

      const description = Object.entries(groups)
        .map(([key, count]) => `${key}${count > 1 ? ` (x${count})` : ""}`)
        .join(", ");

      toast.success(t("notification.correct.yes", { num: msg.length }), {
        description
      });
    } else {
      toast.info(t("notification.correct.no"));
    }
  };

  const onImport = (msg: boolean) => {
    if (msg) {
      toast.success(t("notification.import.yes"));
    } else {
      toast.error(t("notification.import.no"));
    }
  };

  const aiSettingsSaved = () => {
    toast.success(t("notification.ai.settings_saved"));
  };

  const masterCvSaved = () => {
    toast.success(t("notification.ai.master_saved"));
  };

  const copied = () => {
    toast.success(t("notification.ai.copied"));
  };

  const aiError = (message: string) => {
    toast.error(message || t("notification.ai.error"));
  };

  const quotaExceeded = () => {
    toast.error(t("notification.ai.quota"));
  };

  const signedIn = () => {
    toast.success(t("notification.auth.signed_in"));
  };

  const signedOut = () => {
    toast.info(t("notification.auth.signed_out"));
  };

  const magicLinkSent = () => {
    toast.success(t("notification.auth.magic_link"));
  };

  const authError = (message: string) => {
    toast.error(message || t("notification.auth.error"));
  };

  const syncDone = (num: number) => {
    toast.success(t("notification.sync.done", { num }));
  };

  const syncFailed = () => {
    toast.error(t("notification.sync.failed"));
  };

  const profileSaved = () => {
    toast.success(t("notification.profile.saved"));
  };

  const storageError = (message: string) => {
    toast.error(message || t("notification.storage.error"));
  };

  /** Reads served from the local cache because the network was unreachable. */
  const offline = () => {
    toast.info(t("notification.storage.offline"));
  };

  /** A newer version existed on the server and we wrote over it anyway. */
  const staleOverwrite = () => {
    toast.warning(t("notification.storage.stale"));
  };

  return {
    save,
    switch: onSwitch,
    delete: onDelete,
    new: onNew,
    duplicate,
    correct,
    import: onImport,
    aiSettingsSaved,
    masterCvSaved,
    copied,
    aiError,
    quotaExceeded,
    signedIn,
    signedOut,
    magicLinkSent,
    authError,
    syncDone,
    syncFailed,
    profileSaved,
    storageError,
    offline,
    staleOverwrite
  };
};
