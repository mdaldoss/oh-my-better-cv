import * as localForage from "localforage";
import { isClient } from "@renovamen/utils";
import { normalizeBank } from "~/utils/ai/normalize";
import { emptyProfile, type ExperienceProfile } from "./types";
import type { DbServiceResponse } from "~/utils/storage/db";
import type { ExperienceProfileRow, Json } from "~/utils/supabase/database.types";

const STORAGE_KEY = "ohmycv_experience";
/** The pre-bank master CV, migrated on first load and then left in place. */
const LEGACY_KEY = "ohmycv_master_cv";

export type ExperienceRepo = {
  load(): DbServiceResponse<ExperienceProfile>;
  save(profile: ExperienceProfile): DbServiceResponse<ExperienceProfile>;
  clear(): DbServiceResponse<null>;
};

const ok = <T>(data: T) => ({ data, error: null }) as const;
const fail = (message: string) => ({ data: null, error: { message } }) as const;

export class LocalExperienceRepo implements ExperienceRepo {
  public async load(): DbServiceResponse<ExperienceProfile> {
    if (!isClient) return ok(emptyProfile());

    try {
      const saved = await localForage.getItem<ExperienceProfile>(STORAGE_KEY);
      if (saved) return ok({ ...emptyProfile(), ...saved });

      // One-time migration from the old flat master-CV blob. The legacy key is
      // deliberately left behind as cheap insurance.
      const legacy = await localForage.getItem<{
        name?: string;
        content?: string;
        updated_at?: string;
      }>(LEGACY_KEY);

      if (legacy?.content) {
        const migrated: ExperienceProfile = {
          ...emptyProfile(),
          name: legacy.name || "My experience",
          raw_markdown: legacy.content,
          created_at: legacy.updated_at || new Date().toISOString(),
          updated_at: legacy.updated_at || new Date().toISOString()
        };

        await localForage.setItem(STORAGE_KEY, migrated);
        return ok(migrated);
      }

      return ok(emptyProfile());
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Local storage error.");
    }
  }

  public async save(profile: ExperienceProfile): DbServiceResponse<ExperienceProfile> {
    const next = { ...profile, updated_at: new Date().toISOString() };

    try {
      await localForage.setItem(STORAGE_KEY, next);
      return ok(next);
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Local storage error.");
    }
  }

  public async clear(): DbServiceResponse<null> {
    try {
      await localForage.removeItem(STORAGE_KEY);
      return ok(null);
    } catch (error) {
      return fail(error instanceof Error ? error.message : "Local storage error.");
    }
  }
}

const fromRow = (row: ExperienceProfileRow): ExperienceProfile => ({
  id: row.id,
  name: row.name,
  raw_markdown: row.raw_markdown,
  data: row.data ? normalizeBank(row.data) : null,
  extraction_model: row.extraction_model,
  extracted_at: row.extracted_at,
  created_at: row.created_at,
  updated_at: row.updated_at
});

export class SupabaseExperienceRepo implements ExperienceRepo {
  public async load(): DbServiceResponse<ExperienceProfile> {
    const client = useSupabase();
    const { user } = useAuthStore();

    if (!client || !user) return fail("You are not signed in.");

    const { data, error } = await client
      .from("experience_profiles")
      .select("*")
      .eq("user_id", user.id)
      .eq("is_primary", true)
      .maybeSingle();

    if (error) return fail(error.message);
    if (!data) return ok(emptyProfile());

    return ok(fromRow(data as ExperienceProfileRow));
  }

  public async save(profile: ExperienceProfile): DbServiceResponse<ExperienceProfile> {
    const client = useSupabase();
    const { user } = useAuthStore();

    if (!client || !user) return fail("You are not signed in.");

    // One primary profile per user, enforced by a partial unique index — so an
    // upsert on that conflict target is the whole update path. `id` is always
    // present (as `undefined` on first save) so the object literal has one
    // consistent shape rather than a union the query builder can't type well.
    const payload = {
      id: profile.id ?? undefined,
      user_id: user.id,
      name: profile.name,
      raw_markdown: profile.raw_markdown,
      data: profile.data as unknown as Json,
      is_primary: true,
      extraction_model: profile.extraction_model,
      extracted_at: profile.extracted_at
    };

    const { data, error } = await client
      .from("experience_profiles")
      .upsert(payload, { onConflict: "id" })
      .select()
      .maybeSingle();

    if (error) return fail(error.message);
    if (!data) return fail("Could not save your experience profile.");

    return ok(fromRow(data as ExperienceProfileRow));
  }

  public async clear(): DbServiceResponse<null> {
    const client = useSupabase();
    const { user } = useAuthStore();

    if (!client || !user) return fail("You are not signed in.");

    const { error } = await client
      .from("experience_profiles")
      .delete()
      .eq("user_id", user.id);

    if (error) return fail(error.message);

    return ok(null);
  }
}

export const localExperienceRepo = new LocalExperienceRepo();
export const supabaseExperienceRepo = new SupabaseExperienceRepo();
