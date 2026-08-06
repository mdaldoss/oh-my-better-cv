import * as localForage from "localforage";
import { isClient, now } from "@renovamen/utils";
import type { Db } from "~/composables/supabase";
import type { Json, ResumeRow } from "~/utils/supabase/database.types";
import type { ResumeStyles } from "~/composables/stores/style";
import type {
  DbService,
  DbResume,
  DbResumeEmpty,
  DbResumeUpdate,
  DbServiceResponse
} from "./db";

/** Columns we always want back; excludes nothing, but keeps the shape explicit. */
const COLUMNS =
  "id, user_id, client_id, name, markdown, css, styles, client_created_at, client_updated_at, deleted_at, created_at, updated_at";

/**
 * Cloud-backed resume storage.
 *
 * Two impedance mismatches are handled here rather than pushed into the rest of
 * the app, which is the entire reason `DbService` and `DbResume` are unchanged:
 *
 * 1. **Ids.** The app identifies a resume by a numeric `Date.now()` value, which is
 *    baked into the editor route guard, the injected CSS element ids and the v1
 *    JSON export format. Postgres keeps its own uuid primary key and carries the
 *    app's value verbatim in `client_id`.
 *
 * 2. **Timestamps.** Locally these are `String(Date.now())`, and `ResumeInfo.vue`
 *    reads them back with `parseInt`. The `client_*` bigint columns preserve that
 *    exactly; the `timestamptz` columns exist for querying and debugging.
 *
 * Reads are cached to localForage so the PWA still renders the dashboard offline.
 */
export class SupabaseDbService implements DbService {
  // No I/O in the constructor: this class is instantiated at module import, which
  // happens during prerender too.

  private _cacheKey(userId: string) {
    return `ohmycv_cloud_cache_${userId}`;
  }

  private _success<T>(data: T) {
    return { data, error: null } as const;
  }

  private _error(message: string) {
    return { data: null, error: { message } } as const;
  }

  private _notFoundError(id: number) {
    return this._error(`Resume ${id} not found.`);
  }

  /** The client plus the signed-in user id, or an error response. */
  private _ctx(): { client: Db; userId: string } | null {
    if (!isClient) return null;

    const client = useSupabase();
    const { user } = useAuthStore();

    if (!client || !user) return null;

    return { client, userId: user.id };
  }

  private _toDbResume(row: ResumeRow): DbResume {
    return {
      id: Number(row.client_id),
      name: row.name,
      markdown: row.markdown,
      css: row.css,
      styles: row.styles as unknown as ResumeStyles,
      created_at: String(row.client_created_at),
      updated_at: String(row.client_updated_at)
    };
  }

  private async _readCache(userId: string): Promise<DbResume[] | null> {
    try {
      return await localForage.getItem<DbResume[]>(this._cacheKey(userId));
    } catch {
      return null;
    }
  }

  private async _writeCache(userId: string, data: DbResume[]) {
    try {
      await localForage.setItem(this._cacheKey(userId), data);
    } catch {
      // A full or unavailable cache must never fail the actual write.
    }
  }

  public async queryAll(): DbServiceResponse<Array<DbResume>> {
    const ctx = this._ctx();
    if (!ctx) return this._error("You are not signed in.");

    const { data, error } = await ctx.client
      .from("resumes")
      .select(COLUMNS)
      .eq("user_id", ctx.userId)
      .is("deleted_at", null)
      .order("client_updated_at", { ascending: false });

    if (error) {
      // Fall back to the last known good list so the dashboard still renders.
      const cached = await this._readCache(ctx.userId);

      if (cached) {
        useToast().offline();
        return this._success(cached);
      }

      return this._error(error.message);
    }

    const resumes = (data as ResumeRow[]).map((row) => this._toDbResume(row));
    await this._writeCache(ctx.userId, resumes);

    return this._success(resumes);
  }

  public async queryById(id: number): DbServiceResponse<DbResume> {
    const ctx = this._ctx();
    if (!ctx) return this._error("You are not signed in.");

    const { data, error } = await ctx.client
      .from("resumes")
      .select(COLUMNS)
      .eq("user_id", ctx.userId)
      .eq("client_id", id)
      .is("deleted_at", null)
      .maybeSingle();

    if (error) return this._error(error.message);
    if (!data) return this._success(null as unknown as DbResume);

    return this._success(this._toDbResume(data as ResumeRow));
  }

  public async update(
    data: DbResumeUpdate,
    newUpdateTime: boolean
  ): DbServiceResponse<DbResume> {
    const ctx = this._ctx();
    if (!ctx) return this._error("You are not signed in.");

    const { data: existing, error: readError } = await ctx.client
      .from("resumes")
      .select(COLUMNS)
      .eq("user_id", ctx.userId)
      .eq("client_id", data.id)
      .is("deleted_at", null)
      .maybeSingle();

    if (readError) return this._error(readError.message);
    if (!existing) return this._notFoundError(data.id);

    const row = existing as ResumeRow;
    const nextUpdatedAt = newUpdateTime ? now() : Number(row.client_updated_at);

    // Last-write-wins: the user just pressed save, so their intent is clear. But
    // if the server moved on since this tab loaded, say so rather than swallowing
    // the overwrite.
    if (newUpdateTime && Number(row.client_updated_at) > Number(data.updated_at ?? 0))
      useToast().staleOverwrite();

    const patch: Partial<ResumeRow> = { client_updated_at: nextUpdatedAt };

    if (data.name !== undefined) patch.name = data.name;
    if (data.markdown !== undefined) patch.markdown = data.markdown;
    if (data.css !== undefined) patch.css = data.css;
    if (data.styles !== undefined) patch.styles = data.styles as unknown as Json;

    const { data: updated, error } = await ctx.client
      .from("resumes")
      .update(patch)
      .eq("user_id", ctx.userId)
      .eq("client_id", data.id)
      .select(COLUMNS)
      .maybeSingle();

    if (error) return this._error(error.message);
    if (!updated) return this._notFoundError(data.id);

    return this._success(this._toDbResume(updated as ResumeRow));
  }

  public async create(data: DbResumeEmpty | DbResume): DbServiceResponse<DbResume> {
    const ctx = this._ctx();
    if (!ctx) return this._error("You are not signed in.");

    const _now = now();
    const clientId = "id" in data ? data.id : _now;
    const createdAt = "created_at" in data ? Number(data.created_at) : _now;
    const updatedAt = "updated_at" in data ? Number(data.updated_at) : _now;

    const insert = (id: number) => ({
      user_id: ctx.userId,
      client_id: id,
      name: data.name,
      markdown: data.markdown,
      css: data.css,
      styles: data.styles as unknown as Json,
      client_created_at: createdAt,
      client_updated_at: updatedAt
    });

    let { data: created, error } = await ctx.client
      .from("resumes")
      .insert(insert(clientId))
      .select(COLUMNS)
      .maybeSingle();

    // 23505 = unique_violation. Two resumes created in the same millisecond is
    // vanishingly rare, but shifting by 1ms is friendlier than surfacing an error.
    if (error?.code === "23505") {
      ({ data: created, error } = await ctx.client
        .from("resumes")
        .insert(insert(clientId + 1))
        .select(COLUMNS)
        .maybeSingle());
    }

    if (error) return this._error(error.message);
    if (!created) return this._error("Could not create the resume.");

    return this._success(this._toDbResume(created as ResumeRow));
  }

  public async delete(id: number): DbServiceResponse<DbResume> {
    const ctx = this._ctx();
    if (!ctx) return this._error("You are not signed in.");

    // Soft delete — StorageService needs the row back for its toast, and a
    // recoverable delete is the right default for someone's CV.
    const { data, error } = await ctx.client
      .from("resumes")
      .update({ deleted_at: new Date().toISOString() })
      .eq("user_id", ctx.userId)
      .eq("client_id", id)
      .is("deleted_at", null)
      .select(COLUMNS)
      .maybeSingle();

    if (error) return this._error(error.message);
    if (!data) return this._notFoundError(id);

    return this._success(this._toDbResume(data as ResumeRow));
  }
}
