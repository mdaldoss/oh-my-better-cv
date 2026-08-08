import { downloadFile } from "@renovamen/utils";
import type { ValidVersion } from "~/composables/constant";
import { LocalForageDbService } from "./localForage";
import { SupabaseDbService } from "./supabase";
import { setResume, IsValid } from "./utils";
import { MigrateService } from "./migrate";
import type {
  DbService,
  StorageJson,
  StorageJsonData,
  DbResumeUpdate,
  DbResumeEmpty
} from "./db";

const AVAILABLE_SERVICES: Record<string, DbService> = {
  localForage: new LocalForageDbService(),
  supabase: new SupabaseDbService()
  // TODO: Support PGlite: https://github.com/electric-sql/pglite
};

export type StorageBackend = keyof typeof AVAILABLE_SERVICES;

export class StorageService {
  private _db: DbService;
  private _backend: StorageBackend;
  private _version: ValidVersion;

  constructor(service: StorageBackend) {
    const { VERSION } = useConstant();

    this._version = VERSION.CURRENT;
    this._backend = service;
    this._db = AVAILABLE_SERVICES[service];
  }

  /**
   * Swap the backing store. Called from the auth store whenever the session
   * changes — signed out means local IndexedDB, signed in means the cloud.
   */
  public setService(service: StorageBackend) {
    if (!AVAILABLE_SERVICES[service] || service === this._backend) return;

    this._backend = service;
    this._db = AVAILABLE_SERVICES[service];
  }

  public get backend() {
    return this._backend;
  }

  public get isCloud() {
    return this._backend === "supabase";
  }

  private _createEmptyResume(): DbResumeEmpty {
    const { DEFAULT } = useConstant();

    return {
      name: DEFAULT.RESUME_NAME,
      markdown: DEFAULT.MD_CONTENT,
      css: DEFAULT.CSS_CONTENT,
      styles: DEFAULT.STYLES
    };
  }

  /**
   * Surface a storage failure. Local IndexedDB errors were effectively never seen,
   * but a cloud write can fail for ordinary reasons (offline, session expired), so
   * silence is no longer acceptable.
   */
  private _fail(context: string, message: string) {
    console.error(`${context}:`, message);
    useToast().storageError(message);
  }

  public async getResumes() {
    const { data, error } = await this._db.queryAll();

    if (error) this._fail("Get resumes error", error.message);

    return data ?? [];
  }

  public async updateResume(data: DbResumeUpdate, newUpdateTime = true) {
    const { data: updatedData, error } = await this._db.update(data, newUpdateTime);

    if (error) {
      this._fail("Update error", error.message);
    } else {
      const toast = useToast();
      toast.save();
    }

    return updatedData;
  }

  public async createResume(resume?: DbResumeEmpty) {
    const { data, error } = await this._db.create(resume ?? this._createEmptyResume());

    if (error) {
      this._fail("Create error", error.message);
    } else {
      const toast = useToast();
      toast.new();
    }

    return data;
  }

  public async deleteResume(id: number) {
    const { data, error } = await this._db.delete(id);

    if (error) {
      this._fail("Delete error", error.message);
    } else {
      const toast = useToast();
      toast.delete(data!.name);
    }

    return data;
  }

  public async switchToResume(id: number) {
    const { setData } = useDataStore();

    setData("loaded", false);

    const { data, error } = await this._db.queryById(id);

    if (error) {
      this._fail("Switch error", error.message);
    } else if (!data) {
      this._fail("Switch error", `Resume ${id} not found.`);
    } else {
      await setResume(data!);

      const toast = useToast();
      toast.switch(data!.name);

      setData("loaded", true);
    }

    return data;
  }

  public async duplicateResume(id: number) {
    const { data, error } = await this._db.queryById(id);

    if (error) {
      this._fail("Duplicate error", error.message);
    } else if (!data) {
      this._fail("Duplicate error", `Resume ${id} not found.`);
    } else {
      const { id, updated_at, created_at, ...duplicated } = data!;

      const { data: duplicatedData, error: createError } = await this._db.create({
        ...duplicated,
        name: duplicated.name + " Copy"
      });

      if (createError) {
        this._fail("Duplicate error", createError.message);
      } else {
        const toast = useToast();
        toast.duplicate(duplicatedData!.name);
      }
    }
  }

  public async exportToJSON() {
    const data = (await this.getResumes()).reduce((acc, { id, ...resume }) => {
      acc[id] = resume;
      return acc;
    }, {} as StorageJsonData);

    const json: StorageJson = {
      version: this._version,
      data
    };

    downloadFile("ohmycv_data.json", JSON.stringify(json));
  }

  /**
   * Check the validity of and import JSON data
   *
   * TODO: handle migration if needed
   *
   * @param content JSON string
   */
  public async importFromJson(content: string) {
    const toast = useToast();

    const json = (() => {
      try {
        return JSON.parse(content);
      } catch (error) {
        return null;
      }
    })();

    const res = IsValid.importedJson(json);

    // Invalid version or format
    if (!res) {
      console.error("Import error: Invalid data.");
      toast.import(false);
      return;
    }

    // Migrate data if needed
    const migrateService = new MigrateService(res.version);
    const { data } = await migrateService.migrate(res.data);

    for (const [_id, resume] of Object.entries(data)) {
      const id = Number(_id);
      const { data, error } = await this._db.queryById(id);

      if (error) {
        console.error("Import error: Storage error.");
        break;
      }

      if (data) {
        await this._db.update({ id, ...resume }, false);
      } else {
        await this._db.create({ id, ...resume });
      }
    }

    toast.import(true);
  }
}

export const storageService = new StorageService("localForage");

export * from "./db";
export { IsValid } from "./utils";
export {
  countLocalResumes,
  shouldOfferLocalSync,
  markLocalSyncOffered,
  pushLocalToCloud,
  type SyncResult
} from "./sync";
