/**
 * The structured "source of truth" — every role, project and skill the user has,
 * from which each tailored CV is assembled.
 *
 * The important design choice is that achievements are addressable: every bullet
 * has a stable id and its own tags. That is what lets a later tailoring pass
 * *select and reorder real evidence* rather than free-associate prose, and it is
 * what gives the aggressiveness setting something concrete to act on.
 */

export type ExperienceBankVersion = 1;

export type DateRange = {
  /** Free-form so it can be rendered verbatim: "2019-04", "2019", "Spring 2019". */
  start: string;
  end: string | null;
  current?: boolean;
};

export type ExperienceBullet = {
  id: string;
  text: string;
  /** Inferred topic tags, e.g. ["leadership", "python"]. Used for selection. */
  tags: string[];
  /** Quantified outcome, held separately so a rewrite can't quietly drop it. */
  metric?: string;
};

export type ExperienceItem = {
  id: string;
  role: string;
  organization: string;
  location?: string;
  employment_type?: string;
  dates: DateRange;
  summary?: string;
  bullets: ExperienceBullet[];
  tech: string[];
  /** Lets the user pin or exclude a role from tailoring. */
  include_by_default: boolean;
  /** Verbatim slice of the source CV, so the user can check nothing was invented. */
  source_excerpt?: string;
};

export type EducationItem = {
  id: string;
  degree: string;
  institution: string;
  location?: string;
  dates: DateRange;
  details: string[];
};

export type ProjectItem = {
  id: string;
  name: string;
  role?: string;
  url?: string;
  dates?: DateRange;
  description?: string;
  bullets: ExperienceBullet[];
  tech: string[];
};

export type SkillGroup = {
  id: string;
  category: string;
  items: string[];
};

export type LanguageItem = {
  id: string;
  language: string;
  /** CEFR level (A1–C2) or "Native". The Swiss/international template expects this. */
  level: string;
};

export type CertificationItem = {
  id: string;
  name: string;
  issuer?: string;
  date?: string;
  url?: string;
};

export type PersonalLink = {
  id: string;
  label: string;
  url: string;
  /** Iconify icon name, e.g. "tabler:brand-linkedin". */
  icon?: string;
};

export type PersonalDetails = {
  name: string;
  headline?: string;
  email?: string;
  phone?: string;
  location?: string;
  citizenship?: string;
  photo?: string;
  links: PersonalLink[];
};

export type ExtraSection = {
  id: string;
  heading: string;
  markdown: string;
};

export type ExperienceBank = {
  version: ExperienceBankVersion;
  personal: PersonalDetails;
  summary?: string;
  experiences: ExperienceItem[];
  education: EducationItem[];
  projects: ProjectItem[];
  skills: SkillGroup[];
  languages: LanguageItem[];
  certifications: CertificationItem[];
  /**
   * Anything the schema didn't anticipate, kept verbatim. This is the guarantee
   * that importing "all possible experience" never silently loses a section.
   */
  extras: ExtraSection[];
};

/** A stored experience profile, local or cloud. */
export type ExperienceProfile = {
  /** Cloud row id, or null when this profile only exists in the browser. */
  id: string | null;
  name: string;
  raw_markdown: string;
  data: ExperienceBank | null;
  extraction_model: string | null;
  extracted_at: string | null;
  created_at: string;
  updated_at: string;
};

export const emptyBank = (): ExperienceBank => ({
  version: 1,
  personal: { name: "", links: [] },
  experiences: [],
  education: [],
  projects: [],
  skills: [],
  languages: [],
  certifications: [],
  extras: []
});

export const emptyProfile = (): ExperienceProfile => ({
  id: null,
  name: "My experience",
  raw_markdown: "",
  data: null,
  extraction_model: null,
  extracted_at: null,
  created_at: "",
  updated_at: ""
});
