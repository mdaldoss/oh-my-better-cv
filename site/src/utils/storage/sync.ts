import * as localForage from "localforage";
import { LocalForageDbService } from "./localForage";
import type { DbResume } from "./db";
import type { Json } from "~/utils/supabase/database.types";

export type SyncResult = {
  pushed: number;
  skipped: number;
  failed: number;
};

const offeredKey = (userId: string) => `ohmycv_sync_offered_${userId}`;

/**
 * Read local resumes directly, bypassing whichever backend the singleton currently
 * points at — by the time we ask, it has already switched to the cloud.
 */
const localDb = () => new LocalForageDbService();

export const countLocalResumes = async (): Promise<number> => {
  const { data } = await localDb().queryAll();
  return data?.length ?? 0;
};

/** Whether we've already asked this user about their local resumes. */
export const shouldOfferLocalSync = async (userId: string): Promise<boolean> => {
  try {
    const offered = await localForage.getItem<boolean>(offeredKey(userId));
    return !offered;
  } catch {
    return false;
  }
};

export const markLocalSyncOffered = async (userId: string) => {
  try {
    await localForage.setItem(offeredKey(userId), true);
  } catch {
    // Worst case we ask again next time; not worth failing over.
  }
};

/**
 * Copy the browser's resumes into the signed-in user's account.
 *
 * Deliberately additive: rows that already exist for this `client_id` are left
 * alone, and **nothing local is ever deleted**. A duplicate is a nuisance; a
 * deleted CV is not recoverable.
 */
export const pushLocalToCloud = async (): Promise<SyncResult> => {
  const result: SyncResult = { pushed: 0, skipped: 0, failed: 0 };

  const client = useSupabase();
  const { user } = useAuthStore();

  if (!client || !user) return result;

  const { data: local, error } = await localDb().queryAll();

  if (error || !local?.length) return result;

  const { data: existing, error: readError } = await client
    .from("resumes")
    .select("client_id")
    .eq("user_id", user.id);

  if (readError) {
    result.failed = local.length;
    return result;
  }

  const taken = new Set((existing ?? []).map((row) => Number(row.client_id)));
  const toPush = local.filter((resume: DbResume) => !taken.has(resume.id));

  result.skipped = local.length - toPush.length;

  if (!toPush.length) return result;

  const { error: insertError } = await client.from("resumes").insert(
    toPush.map((resume) => ({
      user_id: user.id,
      client_id: resume.id,
      name: resume.name,
      markdown: resume.markdown,
      css: resume.css,
      styles: resume.styles as unknown as Json,
      client_created_at: Number(resume.created_at),
      client_updated_at: Number(resume.updated_at)
    }))
  );

  if (insertError) {
    result.failed = toPush.length;
    return result;
  }

  result.pushed = toPush.length;
  await markLocalSyncOffered(user.id);

  return result;
};
