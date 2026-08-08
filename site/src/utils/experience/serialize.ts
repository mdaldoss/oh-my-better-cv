import type {
  DateRange,
  ExperienceBank,
  ExperienceBullet,
  ExperienceItem
} from "./types";

/**
 * Renders an ExperienceBank into the Markdown + YAML front matter format the app
 * renders.
 *
 * This exists so the *format* is deterministic code rather than a paragraph of
 * English inside a prompt. Previously the entire layout — front matter keys, the
 * icon spans, the `~` definition-list rows, section order — was described to the
 * model on every call, which meant every generation was the model re-deriving the
 * app's file format, and any drift produced a CV that rendered wrong.
 *
 * Now the model decides content; this decides shape.
 */

export type SerializeOptions = {
  /** Override the title shown under the name, e.g. the target job title. */
  headline?: string;
  /** Only include these experience ids (in this order). Defaults to all included. */
  experienceIds?: string[];
};

/** YAML-safe scalar: quote anything that could be misread. */
const yamlScalar = (value: string): string => {
  if (value === "") return '""';
  if (/^[\w][\w .,'()&/+-]*$/.test(value) && !/:\s/.test(value)) return value;
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
};

const icon = (name: string) => `<span class="iconify" data-icon="${name}"></span>`;

const formatDates = (dates: DateRange): string => {
  const end = dates.current || !dates.end ? "Present" : dates.end;

  if (!dates.start) return end === "Present" ? "" : end;

  return `${dates.start} – ${end}`;
};

const bulletLine = (bullet: ExperienceBullet): string => {
  const metric = bullet.metric ? ` (${bullet.metric})` : "";
  return `- ${bullet.text}${metric}`;
};

/**
 * A "title | location | dates" row. markdown-it-deflist turns the `~` lines into a
 * definition list, which the resume CSS lays out as a right-aligned meta row.
 */
const entryHeader = (title: string, meta: string[]): string => {
  const lines = [title];

  for (const item of meta) {
    if (item) lines.push(`  ~ ${item}`);
  }

  return lines.join("\n");
};

const experienceBlock = (item: ExperienceItem): string => {
  const title = [`**${item.role}**`, item.organization].filter(Boolean).join(", ");
  const parts = [entryHeader(title, [item.location ?? "", formatDates(item.dates)])];

  if (item.summary) parts.push(item.summary);
  if (item.bullets.length) parts.push(item.bullets.map(bulletLine).join("\n"));

  return parts.join("\n\n");
};

const frontMatter = (bank: ExperienceBank, options: SerializeOptions): string => {
  const { personal } = bank;
  const lines: string[] = ["---", `name: ${yamlScalar(personal.name)}`];

  if (personal.photo) lines.push(`photo: ${yamlScalar(personal.photo)}`);

  const header: string[] = [];
  const headline = options.headline ?? personal.headline;

  if (headline) {
    header.push(
      "  - text: |",
      `      <span style="font-size: 1.05em; font-weight: 600;">${headline}</span>`
    );
  }

  const contact: Array<{ icon: string; text: string; link?: string }> = [];

  if (personal.phone) contact.push({ icon: "tabler:phone", text: personal.phone });
  if (personal.email)
    contact.push({
      icon: "tabler:mail",
      text: personal.email,
      link: `mailto:${personal.email}`
    });
  if (personal.location)
    contact.push({ icon: "tabler:map-pin", text: personal.location });

  for (const link of personal.links) {
    contact.push({
      icon: link.icon || "tabler:link",
      text: link.label,
      link: link.url
    });
  }

  contact.forEach((item, index) => {
    header.push(`  - text: ${icon(item.icon)} ${item.text}`);
    if (item.link) header.push(`    link: ${item.link}`);
    // Break the line before the first contact item, and again halfway through, so
    // the header doesn't run off the page.
    if (index === 0 || index === Math.ceil(contact.length / 2)) {
      header.push("    newLine: true");
    }
  });

  if (header.length) lines.push("header:", ...header);

  lines.push("---");

  return lines.join("\n");
};

export const bankToMarkdown = (
  bank: ExperienceBank,
  options: SerializeOptions = {}
): string => {
  const sections: string[] = [frontMatter(bank, options)];

  const push = (heading: string, body: string) => {
    if (body.trim()) sections.push(`## ${heading}\n\n${body.trim()}`);
  };

  if (bank.summary) push("Profile", bank.summary);

  if (bank.skills.length) {
    push(
      "Key Skills",
      bank.skills
        .map((group) =>
          group.category
            ? `- **${group.category}**: ${group.items.join(", ")}`
            : `- ${group.items.join(", ")}`
        )
        .join("\n")
    );
  }

  const selected = options.experienceIds
    ? (options.experienceIds
        .map((id) => bank.experiences.find((item) => item.id === id))
        .filter(Boolean) as ExperienceItem[])
    : bank.experiences.filter((item) => item.include_by_default);

  if (selected.length) {
    push("Professional Experience", selected.map(experienceBlock).join("\n\n"));
  }

  if (bank.projects.length) {
    push(
      "Projects",
      bank.projects
        .map((project) => {
          const title = project.url
            ? `**[${project.name}](${project.url})**`
            : `**${project.name}**`;
          const parts = [
            entryHeader(
              [title, project.role].filter(Boolean).join(", "),
              project.dates ? [formatDates(project.dates)] : []
            )
          ];

          if (project.description) parts.push(project.description);
          if (project.bullets.length)
            parts.push(project.bullets.map(bulletLine).join("\n"));

          return parts.join("\n\n");
        })
        .join("\n\n")
    );
  }

  if (bank.education.length) {
    push(
      "Education",
      bank.education
        .map((item) => {
          const title = [`**${item.degree}**`, item.institution]
            .filter(Boolean)
            .join(", ");
          const parts = [
            entryHeader(title, [item.location ?? "", formatDates(item.dates)])
          ];

          if (item.details.length)
            parts.push(item.details.map((detail) => `- ${detail}`).join("\n"));

          return parts.join("\n\n");
        })
        .join("\n\n")
    );
  }

  if (bank.languages.length) {
    push(
      "Languages",
      bank.languages.map((item) => `${item.language}\n  ~ ${item.level}`).join("\n\n")
    );
  }

  if (bank.certifications.length) {
    push(
      "Certifications",
      bank.certifications
        .map((item) => {
          const name = item.url ? `[${item.name}](${item.url})` : item.name;
          const meta = [item.issuer, item.date].filter(Boolean).join(", ");
          return meta ? `- ${name} — ${meta}` : `- ${name}`;
        })
        .join("\n")
    );
  }

  for (const extra of bank.extras) {
    push(extra.heading || "Additional", extra.markdown);
  }

  return sections.join("\n\n") + "\n";
};

/**
 * Narrow a bank down to a subset before sending it to the model — fewer tokens and
 * a sharper prompt. Phase 2 uses this to act on the aggressiveness setting.
 */
export const pickForPrompt = (
  bank: ExperienceBank,
  opts: { include?: string[]; exclude?: string[] } = {}
): ExperienceBank => {
  const { include, exclude } = opts;

  const experiences = bank.experiences.filter((item) => {
    if (exclude?.includes(item.id)) return false;
    if (include) return include.includes(item.id);
    return true;
  });

  return { ...bank, experiences };
};
