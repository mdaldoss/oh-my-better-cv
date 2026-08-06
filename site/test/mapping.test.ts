import { describe, expect, it } from "vitest";
import { mapRowToDbResume } from "~/utils/storage/mapping";
import type { ResumeRow } from "~/utils/supabase/database.types";

const row = (overrides: Partial<ResumeRow> = {}): ResumeRow => ({
  id: "11111111-1111-1111-1111-111111111111",
  user_id: "22222222-2222-2222-2222-222222222222",
  client_id: 1735689600000,
  name: "My Resume",
  markdown: "# Hi",
  css: "",
  styles: { marginV: 40 } as unknown as ResumeRow["styles"],
  client_created_at: 1735689600000,
  client_updated_at: 1735689650000,
  deleted_at: null,
  created_at: "2025-01-01T00:00:00.000Z",
  updated_at: "2025-01-01T00:00:50.000Z",
  ...overrides
});

describe("mapRowToDbResume", () => {
  it("returns a numeric id, not the uuid primary key", () => {
    const resume = mapRowToDbResume(row());
    expect(typeof resume.id).toBe("number");
    expect(resume.id).toBe(1735689600000);
  });

  it("preserves the client_id exactly, including precision at Number.MAX_SAFE_INTEGER scale", () => {
    // Date.now() values comfortably fit well under MAX_SAFE_INTEGER for the
    // foreseeable future, but the round-trip through Postgres bigint -> JS
    // number is exactly the thing that would silently corrupt an id.
    const bigId = 1893456000000; // 2030-01-01
    const resume = mapRowToDbResume(row({ client_id: bigId }));
    expect(resume.id).toBe(bigId);
  });

  it("stringifies timestamps as epoch milliseconds, matching the local storage format", () => {
    const resume = mapRowToDbResume(row());

    expect(typeof resume.created_at).toBe("string");
    expect(typeof resume.updated_at).toBe("string");

    // ResumeInfo.vue reads these back with parseInt — the contract this test
    // exists to protect.
    expect(Number.isInteger(parseInt(resume.created_at, 10))).toBe(true);
    expect(Number.isInteger(parseInt(resume.updated_at, 10))).toBe(true);
    expect(parseInt(resume.updated_at, 10)).toBe(1735689650000);
  });

  it("maps client_created_at / client_updated_at, not the timestamptz columns", () => {
    const resume = mapRowToDbResume(
      row({
        client_created_at: 1000,
        client_updated_at: 2000,
        created_at: "2099-01-01T00:00:00.000Z",
        updated_at: "2099-01-01T00:00:00.000Z"
      })
    );

    expect(resume.created_at).toBe("1000");
    expect(resume.updated_at).toBe("2000");
  });

  it("carries name, markdown, css and styles through unchanged", () => {
    const resume = mapRowToDbResume(
      row({ name: "Custom", markdown: "body", css: ".a{}" })
    );

    expect(resume.name).toBe("Custom");
    expect(resume.markdown).toBe("body");
    expect(resume.css).toBe(".a{}");
    expect(resume.styles).toEqual({ marginV: 40 });
  });
});
