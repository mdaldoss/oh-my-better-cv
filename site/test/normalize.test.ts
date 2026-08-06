import { describe, expect, it } from "vitest";
import {
  extractJson,
  normalizeAnalysis,
  normalizeBank,
  stripCodeFence
} from "~/utils/ai/normalize";

describe("extractJson", () => {
  it("parses a clean JSON object", () => {
    expect(extractJson('{"a": 1}')).toEqual({ a: 1 });
  });

  it("pulls a JSON object out of surrounding prose", () => {
    expect(extractJson('Sure, here you go:\n{"a": 1}\nHope that helps!')).toEqual({
      a: 1
    });
  });

  it("throws AiError on unparseable text", () => {
    expect(() => extractJson("not json at all")).toThrow();
  });
});

describe("stripCodeFence", () => {
  it("removes a ```markdown fence", () => {
    expect(stripCodeFence("```markdown\n# Hi\n```")).toBe("# Hi");
  });

  it("removes a bare ``` fence", () => {
    expect(stripCodeFence("```\n# Hi\n```")).toBe("# Hi");
  });

  it("leaves unfenced text alone", () => {
    expect(stripCodeFence("# Hi")).toBe("# Hi");
  });
});

describe("normalizeAnalysis", () => {
  it("fills in a well-formed result", () => {
    const result = normalizeAnalysis({
      score: 82.6,
      verdict: "Strong fit",
      core_points: ["a", "b"],
      matched: [{ skill: "TypeScript", evidence: "5 years" }],
      missing: [{ skill: "Rust", importance: "high", how_to_address: "Learn it" }],
      keywords: ["typescript"],
      recommendations: ["Add metrics"]
    });

    expect(result.score).toBe(83);
    expect(result.matched).toHaveLength(1);
    expect(result.missing[0].importance).toBe("high");
  });

  it("never throws on garbage input and always returns valid shape", () => {
    for (const input of [null, undefined, "a string", 42, [], {}, { score: "NaN" }]) {
      const result = normalizeAnalysis(input);
      expect(result.score).toBeGreaterThanOrEqual(0);
      expect(result.score).toBeLessThanOrEqual(100);
      expect(Array.isArray(result.core_points)).toBe(true);
      expect(Array.isArray(result.matched)).toBe(true);
      expect(Array.isArray(result.missing)).toBe(true);
    }
  });

  it("clamps out-of-range scores and defaults a bad importance", () => {
    const result = normalizeAnalysis({
      score: 500,
      missing: [{ skill: "X", importance: "extreme" }]
    });

    expect(result.score).toBe(100);
    expect(result.missing[0].importance).toBe("medium");
  });

  it("drops matched/missing entries with no skill name", () => {
    const result = normalizeAnalysis({
      matched: [{ skill: "", evidence: "n/a" }, { skill: "Real" }],
      missing: [{ skill: "" }]
    });

    expect(result.matched).toHaveLength(1);
    expect(result.matched[0].skill).toBe("Real");
    expect(result.missing).toHaveLength(0);
  });
});

describe("normalizeBank", () => {
  it("never throws — the highest-value guarantee of this module", () => {
    const inputs: unknown[] = [
      null,
      undefined,
      "",
      "not an object",
      42,
      [],
      {},
      { experiences: "not an array" },
      { experiences: [null, undefined, 42, "x", {}] },
      { personal: null },
      { skills: ["Python", { category: "Cloud" }, { items: ["AWS", "GCP"] }] },
      { languages: [{ language: "" }, { language: "English", level: "C1" }] }
    ];

    for (const input of inputs) {
      expect(() => normalizeBank(input)).not.toThrow();
    }
  });

  it("produces a fully-shaped empty bank from nothing", () => {
    const bank = normalizeBank({});

    expect(bank.version).toBe(1);
    expect(bank.personal).toEqual({ name: "", links: [] });
    expect(bank.experiences).toEqual([]);
    expect(bank.education).toEqual([]);
    expect(bank.skills).toEqual([]);
    expect(bank.extras).toEqual([]);
  });

  it("backfills missing ids on every item and bullet", () => {
    const bank = normalizeBank({
      experiences: [
        {
          role: "Engineer",
          organization: "Acme",
          bullets: [{ text: "Shipped a thing" }, "Shipped as a plain string too"]
        }
      ]
    });

    expect(bank.experiences).toHaveLength(1);
    expect(bank.experiences[0].id).toBeTruthy();
    expect(bank.experiences[0].bullets).toHaveLength(2);
    for (const bullet of bank.experiences[0].bullets) {
      expect(bullet.id).toBeTruthy();
      expect(bullet.text.length).toBeGreaterThan(0);
    }
  });

  it("drops experience/education entries with no identifying field", () => {
    const bank = normalizeBank({
      experiences: [{ role: "", organization: "" }, { role: "Real Role" }],
      education: [{ degree: "", institution: "" }]
    });

    expect(bank.experiences).toHaveLength(1);
    expect(bank.experiences[0].role).toBe("Real Role");
    expect(bank.education).toHaveLength(0);
  });

  it("marks a role as current when the end date says so", () => {
    const bank = normalizeBank({
      experiences: [
        {
          role: "Engineer",
          organization: "Acme",
          dates: { start: "2020", end: "Present" }
        }
      ]
    });

    expect(bank.experiences[0].dates.current).toBe(true);
    expect(bank.experiences[0].dates.end).toBeNull();
  });

  it("keeps unmodeled content in extras rather than dropping it", () => {
    const bank = normalizeBank({
      extras: [{ heading: "Volunteering", markdown: "- Ran a food drive" }]
    });

    expect(bank.extras).toHaveLength(1);
    expect(bank.extras[0].markdown).toContain("food drive");
  });
});
