import type { AnalysisResult } from "./types";

/**
 * The app's resume file format, described for the model.
 *
 * Kept as one exported constant because extraction, tailoring, cover letters and
 * (later) template placeholders all have to agree on it. Note that
 * `bankToMarkdown()` in `~/utils/experience/serialize` produces this same shape
 * deterministically — prefer that whenever the content is already structured, and
 * use this spec only when the model itself has to emit the Markdown.
 */
export const RESUME_FORMAT_SPEC = `1. Start with YAML front matter between "---" lines:
---
name: <the candidate's real name>
header:
  - text: |
      <span style="font-size: 1.05em; font-weight: 600;"><the TARGET job title></span>
  - text: <span class="iconify" data-icon="tabler:phone"></span> <real phone>
    newLine: true
  - text: <span class="iconify" data-icon="tabler:mail"></span> <real email>
    link: mailto:<real email>
  - text: <span class="iconify" data-icon="tabler:map-pin"></span> <real location>
  - text: <span class="iconify" data-icon="tabler:brand-linkedin"></span> <real linkedin, if present>
    link: <real linkedin url, if present>
    newLine: true
---
Only include header items for contact details that actually exist in the source CV.

2. Then "## " sections. Use only sections that have real content, in this order when available: Profile, Key Skills, Professional Experience, Education, Languages, Certifications.

3. For each experience / education entry use this exact pattern (a definition list gives the "title | location | dates" row):
**<Role>**, <Company>
  ~ <Location>
  ~ <Start> – <End>

4. Use "- " bullet points for achievements. Lead each bullet with impact; keep the candidate's real metrics.

5. **Bold** the most relevant skills and keywords for THIS job.

6. If the source CV lists languages, include a Languages section using the pattern:
<Language>
  ~ <Level>`;

export const ANALYZE_SYSTEM = `You are an expert technical recruiter and career coach who specialises in the Swiss and wider international job market. You compare a candidate's full CV against a target job description and produce an honest, structured assessment.

Be rigorous and concrete:
- Base the fit score mainly on how well the candidate meets the *hard* requirements (must-haves), then adjust for nice-to-haves and seniority.
- Be honest. Do not inflate the score. A typical decent-but-not-perfect match is 55–75.
- Ground every matched strength in actual evidence from the CV.
- Sort missing items by importance (high first) and give practical advice for each.

Respond with a single valid JSON object and nothing else (no prose, no code fences).`;

export const buildAnalyzeUser = (
  masterCv: string,
  jobDescription: string
): string => `Compare the candidate's CV against the job description and return ONLY a JSON object with exactly this shape:

{
  "score": <integer 0-100, overall fit>,
  "verdict": "<one or two sentence honest summary of the fit>",
  "core_points": ["<3-5 things this role is really about / what the employer most wants>"],
  "matched": [{ "skill": "<requirement the candidate meets>", "evidence": "<where in the CV>" }],
  "missing": [{ "skill": "<requirement that is missing or under-sold>", "importance": "high|medium|low", "how_to_address": "<concrete advice>" }],
  "keywords": ["<important keywords from the job description the CV should contain for ATS>"],
  "recommendations": ["<actionable bullets to improve the match>"]
}

Keep each array to at most 8 of the most important items. Use the same language as the job description.

=== CANDIDATE CV (full content) ===
${masterCv}

=== TARGET JOB DESCRIPTION ===
${jobDescription}`;

export const TAILOR_SYSTEM = `You are an expert CV writer for the Swiss and wider international market. You rewrite and reorganise a candidate's existing CV so it is tailored to one specific job — truthfully.

Hard rules:
- NEVER invent experience, employers, job titles, degrees, dates, metrics or skills that are not supported by the source CV.
- You may re-frame, re-order, re-prioritise and re-word the candidate's real experience to match the role, and you may drop content that is irrelevant to this job.
- Lead with impact and the achievements most relevant to the target role.
- Use **bold** to highlight the skills, technologies and keywords that matter most for this specific job, so they stand out to a recruiter and an ATS.
- Keep it concise (ideally one page).`;

export const buildTailorUser = (
  masterCv: string,
  jobDescription: string,
  analysis: AnalysisResult | null
): string => {
  const focus = analysis
    ? `\n\n=== WHAT TO EMPHASISE (from a prior analysis) ===\nCore points: ${analysis.core_points.join("; ")}\nKeywords to surface (only if truthful): ${analysis.keywords.join(", ")}\nGaps to address by re-framing real experience: ${analysis.missing
        .map((m) => m.skill)
        .join(", ")}`
    : "";

  return `Rewrite the candidate's CV so it is tailored to the target job below.

Output the result as Markdown in EXACTLY this resume format (this is what the app renders):

${RESUME_FORMAT_SPEC}

Output ONLY the Markdown CV. No commentary before or after, no code fences.${focus}

=== CANDIDATE CV (full content / source of truth) ===
${masterCv}

=== TARGET JOB DESCRIPTION ===
${jobDescription}`;
};

export const EXTRACT_SYSTEM = `You are a meticulous CV parser. You read a candidate's complete career history and turn it into structured JSON, losing nothing.

Hard rules:
- NEVER invent, infer or embellish. Every field must be supported by the source text. If something is not stated, leave it out rather than guessing.
- Do not summarise away detail. This is the candidate's master record, not a tailored CV — keep every role, every project and every achievement bullet.
- Anything that does not fit the schema's named sections goes into "extras" verbatim, as Markdown. Never silently drop a section.
- Split achievements into individual bullets. Keep the candidate's own numbers and metrics exactly as written.
- Dates: use "YYYY-MM" when a month is given, "YYYY" when only a year is. Set "current": true for ongoing roles.

Respond with a single valid JSON object and nothing else (no prose, no code fences).`;

export const buildExtractUser = (
  rawCv: string
): string => `Parse the CV below into JSON with exactly this shape:

{
  "personal": {
    "name": "<full name>",
    "headline": "<current title or professional headline, if stated>",
    "email": "", "phone": "", "location": "", "citizenship": "",
    "links": [{ "label": "LinkedIn", "url": "https://...", "icon": "tabler:brand-linkedin" }]
  },
  "summary": "<the candidate's profile/summary paragraph, if present>",
  "experiences": [{
    "role": "<job title>",
    "organization": "<employer>",
    "location": "<city, country>",
    "employment_type": "<full-time | contract | internship, if stated>",
    "dates": { "start": "YYYY-MM", "end": "YYYY-MM", "current": false },
    "summary": "<one-line scope of the role, if stated>",
    "bullets": [{ "text": "<one achievement>", "tags": ["<topic>", "<technology>"], "metric": "<the quantified outcome, if the bullet has one>" }],
    "tech": ["<technologies used in this role>"],
    "source_excerpt": "<the verbatim lines from the source CV this entry came from>"
  }],
  "education": [{ "degree": "", "institution": "", "location": "", "dates": { "start": "", "end": "" }, "details": ["<thesis, honours, relevant coursework>"] }],
  "projects": [{ "name": "", "role": "", "url": "", "dates": { "start": "", "end": "" }, "description": "", "bullets": [{ "text": "", "tags": [] }], "tech": [] }],
  "skills": [{ "category": "<e.g. Languages, Cloud, Tools>", "items": ["<skill>"] }],
  "languages": [{ "language": "", "level": "<CEFR level such as C1, or Native>" }],
  "certifications": [{ "name": "", "issuer": "", "date": "", "url": "" }],
  "extras": [{ "heading": "<section title from the CV>", "markdown": "<the section content, verbatim>" }]
}

Omit any key whose value is not present in the source. Use empty arrays for sections the CV does not have. Write "tags" as short lowercase topic keywords that would help match this bullet to a job requirement later.

Fill "source_excerpt" for every experience entry — it is shown to the candidate so they can verify nothing was fabricated.

=== CANDIDATE CV (full text) ===
${rawCv}`;
