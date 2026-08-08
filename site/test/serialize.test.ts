import { describe, expect, it } from "vitest";
import { bankToMarkdown, pickForPrompt } from "~/utils/experience/serialize";
import { emptyBank } from "~/utils/experience/types";
import type { ExperienceBank } from "~/utils/experience/types";

const sampleBank = (): ExperienceBank => ({
  ...emptyBank(),
  personal: {
    name: "Ada Lovelace",
    headline: "Senior Engineer",
    email: "ada@example.com",
    phone: "+41 79 123 45 67",
    location: "Zürich, CH",
    links: [
      {
        id: "l1",
        label: "LinkedIn",
        url: "https://linkedin.com/in/ada",
        icon: "tabler:brand-linkedin"
      }
    ]
  },
  summary: "Pragmatic engineer with a focus on shipping.",
  experiences: [
    {
      id: "e1",
      role: "Senior Engineer",
      organization: "Analytical Engines Ltd",
      location: "Zürich",
      dates: { start: "2021-04", end: null, current: true },
      bullets: [
        { id: "b1", text: "Cut deploy time in half", tags: ["ci"], metric: "50%" },
        { id: "b2", text: "Mentored two juniors", tags: ["leadership"] }
      ],
      tech: ["TypeScript"],
      include_by_default: true
    },
    {
      id: "e2",
      role: "Excluded Role",
      organization: "Other Co",
      dates: { start: "2018", end: "2020" },
      bullets: [],
      tech: [],
      include_by_default: false
    }
  ],
  education: [
    {
      id: "ed1",
      degree: "BSc Computer Science",
      institution: "ETH Zürich",
      dates: { start: "2014", end: "2018" },
      details: []
    }
  ],
  skills: [{ id: "s1", category: "Languages", items: ["TypeScript", "Python"] }],
  languages: [{ id: "lang1", language: "English", level: "C2" }],
  certifications: [{ id: "c1", name: "AWS SAA", issuer: "AWS", date: "2022" }],
  extras: [{ id: "x1", heading: "Volunteering", markdown: "- Ran a food drive" }]
});

describe("bankToMarkdown", () => {
  it("includes front matter with the candidate's name", () => {
    const md = bankToMarkdown(sampleBank());
    expect(md).toMatch(/^---\nname: Ada Lovelace/);
    expect(md).toContain("---\n");
  });

  it("only includes experiences flagged include_by_default", () => {
    const md = bankToMarkdown(sampleBank());
    expect(md).toContain("Senior Engineer");
    expect(md).toContain("Analytical Engines Ltd");
    expect(md).not.toContain("Excluded Role");
  });

  it("renders bullets with their metric inline", () => {
    const md = bankToMarkdown(sampleBank());
    expect(md).toContain("- Cut deploy time in half (50%)");
  });

  it("renders an ongoing role as Present", () => {
    const md = bankToMarkdown(sampleBank());
    expect(md).toContain("2021-04 – Present");
  });

  it("includes every populated section in the expected order", () => {
    const md = bankToMarkdown(sampleBank());
    const order = [
      "## Profile",
      "## Key Skills",
      "## Professional Experience",
      "## Education",
      "## Languages",
      "## Certifications",
      "## Volunteering"
    ];
    const positions = order.map((heading) => md.indexOf(heading));

    expect(positions.every((pos) => pos !== -1)).toBe(true);
    expect([...positions].sort((a, b) => a - b)).toEqual(positions);
  });

  it("omits sections with no content", () => {
    const bank = { ...emptyBank(), personal: { name: "Nobody", links: [] } };
    const md = bankToMarkdown(bank);

    expect(md).not.toContain("## Profile");
    expect(md).not.toContain("## Professional Experience");
    expect(md).not.toContain("## Education");
  });

  it("never throws on an empty bank", () => {
    expect(() => bankToMarkdown(emptyBank())).not.toThrow();
  });

  it("respects an explicit experienceIds selection over include_by_default", () => {
    const md = bankToMarkdown(sampleBank(), { experienceIds: ["e2"] });
    expect(md).toContain("Excluded Role");
    expect(md).not.toContain("Analytical Engines Ltd");
  });

  it("uses the headline override when given one (e.g. a target job title)", () => {
    const md = bankToMarkdown(sampleBank(), { headline: "Staff Engineer" });
    expect(md).toContain("Staff Engineer");
  });
});

describe("pickForPrompt", () => {
  it("filters experiences to an include list", () => {
    const picked = pickForPrompt(sampleBank(), { include: ["e1"] });
    expect(picked.experiences.map((e) => e.id)).toEqual(["e1"]);
  });

  it("filters experiences by an exclude list", () => {
    const picked = pickForPrompt(sampleBank(), { exclude: ["e2"] });
    expect(picked.experiences.map((e) => e.id)).toEqual(["e1"]);
  });

  it("returns everything when given no options", () => {
    const bank = sampleBank();
    const picked = pickForPrompt(bank);
    expect(picked.experiences).toHaveLength(bank.experiences.length);
  });
});
