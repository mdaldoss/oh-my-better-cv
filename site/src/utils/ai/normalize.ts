import { AiError } from "./errors";
import { emptyBank } from "~/utils/experience/types";
import type {
  CertificationItem,
  DateRange,
  EducationItem,
  ExperienceBank,
  ExperienceBullet,
  ExperienceItem,
  ExtraSection,
  LanguageItem,
  PersonalDetails,
  PersonalLink,
  ProjectItem,
  SkillGroup
} from "~/utils/experience/types";
import type {
  AnalysisResult,
  MatchedSkill,
  MissingSkill,
  SkillImportance
} from "./types";

/**
 * Defensive coercion of model output into the shapes the app renders.
 *
 * Nothing in here may throw on a missing or mistyped field. A model returning a
 * slightly-off shape is the most likely runtime failure in the whole feature, and
 * the correct response is a partially-filled structure the user can fix by hand —
 * not a crash that loses their import.
 *
 * These functions are deliberately free of Nuxt auto-imports so they can be unit
 * tested in a plain node environment.
 */

type JsonObject = Record<string, unknown>;

const isObject = (value: unknown): value is JsonObject =>
  typeof value === "object" && value !== null && !Array.isArray(value);

export const asRecord = (value: unknown): JsonObject => (isObject(value) ? value : {});

export const asString = (value: unknown): string =>
  typeof value === "string" ? value : value == null ? "" : String(value);

const asOptionalString = (value: unknown): string | undefined => {
  const str = asString(value).trim();
  return str || undefined;
};

export const asArray = <T>(value: unknown, map: (item: unknown) => T): T[] =>
  Array.isArray(value) ? value.map(map).filter(Boolean) : [];

const asStringArray = (value: unknown): string[] =>
  asArray<string>(value, asString)
    .map((item) => item.trim())
    .filter(Boolean);

const asBoolean = (value: unknown, fallback: boolean): boolean =>
  typeof value === "boolean" ? value : fallback;

const asImportance = (value: unknown): SkillImportance =>
  value === "high" || value === "medium" || value === "low" ? value : "medium";

/** Stable id generator with a fallback for environments without `crypto.randomUUID`. */
export const newId = (): string => {
  const c = globalThis.crypto;
  if (c && typeof c.randomUUID === "function") return c.randomUUID();
  return `id-${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
};

const asId = (value: unknown): string => asString(value).trim() || newId();

/** Pull the first balanced JSON object out of a string, tolerating stray prose. */
export const extractJson = (text: string): unknown => {
  const trimmed = text.trim();

  try {
    return JSON.parse(trimmed);
  } catch {
    // fall through to brace extraction
  }

  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");

  if (start !== -1 && end > start) {
    try {
      return JSON.parse(trimmed.slice(start, end + 1));
    } catch {
      // fall through
    }
  }

  throw new AiError("The AI response was not valid JSON. Please try again.");
};

/** Remove surrounding ```markdown / ``` fences a model sometimes adds. */
export const stripCodeFence = (text: string): string => {
  const trimmed = text.trim();
  const match = trimmed.match(/^```(?:markdown|md)?\s*\n([\s\S]*?)\n```$/);
  return (match ? match[1] : trimmed).trim();
};

/** Coerce a raw parsed value into a well-formed AnalysisResult. */
export const normalizeAnalysis = (raw: unknown): AnalysisResult => {
  const obj = asRecord(raw);
  const score = Math.max(0, Math.min(100, Math.round(Number(obj.score) || 0)));

  return {
    score,
    verdict: asString(obj.verdict),
    core_points: asStringArray(obj.core_points),
    matched: asArray<MatchedSkill>(obj.matched, (item) => {
      const m = asRecord(item);
      return { skill: asString(m.skill), evidence: asString(m.evidence) };
    }).filter((m) => m.skill),
    missing: asArray<MissingSkill>(obj.missing, (item) => {
      const m = asRecord(item);
      return {
        skill: asString(m.skill),
        importance: asImportance(m.importance),
        how_to_address: asString(m.how_to_address)
      };
    }).filter((m) => m.skill),
    keywords: asStringArray(obj.keywords),
    recommendations: asStringArray(obj.recommendations)
  };
};

// ---------------------------------------------------------------------------
// Experience bank
// ---------------------------------------------------------------------------

const asDateRange = (value: unknown): DateRange => {
  const obj = asRecord(value);
  const end = asString(obj.end).trim();
  const current = asBoolean(obj.current, false) || /^(present|current|now)$/i.test(end);

  return {
    start: asString(obj.start).trim(),
    end: current || !end ? null : end,
    ...(current ? { current: true } : {})
  };
};

const asBullets = (value: unknown): ExperienceBullet[] =>
  asArray<ExperienceBullet | null>(value, (item) => {
    // Tolerate a plain array of strings, which models often return.
    if (typeof item === "string") {
      const text = item.trim();
      return text ? { id: newId(), text, tags: [] } : null;
    }

    const b = asRecord(item);
    const text = asString(b.text).trim();

    if (!text) return null;

    return {
      id: asId(b.id),
      text,
      tags: asStringArray(b.tags),
      ...(asOptionalString(b.metric) ? { metric: asOptionalString(b.metric) } : {})
    };
  }).filter((b): b is ExperienceBullet => b !== null);

const asPersonal = (value: unknown): PersonalDetails => {
  const p = asRecord(value);

  return {
    name: asString(p.name).trim(),
    headline: asOptionalString(p.headline),
    email: asOptionalString(p.email),
    phone: asOptionalString(p.phone),
    location: asOptionalString(p.location),
    citizenship: asOptionalString(p.citizenship),
    photo: asOptionalString(p.photo),
    links: asArray<PersonalLink | null>(p.links, (item) => {
      const l = asRecord(item);
      const url = asString(l.url).trim();

      if (!url) return null;

      return {
        id: asId(l.id),
        label: asString(l.label).trim() || url,
        url,
        ...(asOptionalString(l.icon) ? { icon: asOptionalString(l.icon) } : {})
      };
    }).filter((l): l is PersonalLink => l !== null)
  };
};

/**
 * Coerce raw model output into an ExperienceBank.
 *
 * Every collection defaults to empty, every id is backfilled, and items with no
 * usable identity (a role with neither title nor employer) are dropped rather than
 * rendered as blanks.
 */
export const normalizeBank = (raw: unknown): ExperienceBank => {
  const obj = asRecord(raw);
  const bank = emptyBank();

  bank.personal = asPersonal(obj.personal);
  bank.summary = asOptionalString(obj.summary);

  bank.experiences = asArray<ExperienceItem | null>(obj.experiences, (item) => {
    const e = asRecord(item);
    const role = asString(e.role).trim();
    const organization = asString(e.organization ?? e.company).trim();

    if (!role && !organization) return null;

    return {
      id: asId(e.id),
      role,
      organization,
      location: asOptionalString(e.location),
      employment_type: asOptionalString(e.employment_type),
      dates: asDateRange(e.dates),
      summary: asOptionalString(e.summary),
      bullets: asBullets(e.bullets),
      tech: asStringArray(e.tech),
      include_by_default: asBoolean(e.include_by_default, true),
      ...(asOptionalString(e.source_excerpt)
        ? { source_excerpt: asOptionalString(e.source_excerpt) }
        : {})
    };
  }).filter((e): e is ExperienceItem => e !== null);

  bank.education = asArray<EducationItem | null>(obj.education, (item) => {
    const e = asRecord(item);
    const degree = asString(e.degree).trim();
    const institution = asString(e.institution ?? e.school).trim();

    if (!degree && !institution) return null;

    return {
      id: asId(e.id),
      degree,
      institution,
      location: asOptionalString(e.location),
      dates: asDateRange(e.dates),
      details: asStringArray(e.details)
    };
  }).filter((e): e is EducationItem => e !== null);

  bank.projects = asArray<ProjectItem | null>(obj.projects, (item) => {
    const p = asRecord(item);
    const name = asString(p.name).trim();

    if (!name) return null;

    return {
      id: asId(p.id),
      name,
      role: asOptionalString(p.role),
      url: asOptionalString(p.url),
      ...(p.dates ? { dates: asDateRange(p.dates) } : {}),
      description: asOptionalString(p.description),
      bullets: asBullets(p.bullets),
      tech: asStringArray(p.tech)
    };
  }).filter((p): p is ProjectItem => p !== null);

  bank.skills = asArray<SkillGroup | null>(obj.skills, (item) => {
    // A bare string list is a reasonable thing for a model to return.
    if (typeof item === "string") {
      const name = item.trim();
      return name ? { id: newId(), category: "", items: [name] } : null;
    }

    const s = asRecord(item);
    const items = asStringArray(s.items);

    if (!items.length) return null;

    return {
      id: asId(s.id),
      category: asString(s.category ?? s.name).trim(),
      items
    };
  }).filter((s): s is SkillGroup => s !== null);

  bank.languages = asArray<LanguageItem | null>(obj.languages, (item) => {
    const l = asRecord(item);
    const language = asString(l.language ?? l.name).trim();

    if (!language) return null;

    return { id: asId(l.id), language, level: asString(l.level).trim() };
  }).filter((l): l is LanguageItem => l !== null);

  bank.certifications = asArray<CertificationItem | null>(obj.certifications, (item) => {
    const c = asRecord(item);
    const name = asString(c.name).trim();

    if (!name) return null;

    return {
      id: asId(c.id),
      name,
      issuer: asOptionalString(c.issuer),
      date: asOptionalString(c.date),
      url: asOptionalString(c.url)
    };
  }).filter((c): c is CertificationItem => c !== null);

  bank.extras = asArray<ExtraSection | null>(obj.extras, (item) => {
    const x = asRecord(item);
    const markdown = asString(x.markdown ?? x.content).trim();

    if (!markdown) return null;

    return { id: asId(x.id), heading: asString(x.heading).trim(), markdown };
  }).filter((x): x is ExtraSection => x !== null);

  return bank;
};
