/**
 * A past AI tailoring run — "history of the customised CV". Cloud-only by design:
 * there's no local-storage equivalent, so this feature is naturally gated on
 * being signed in, unlike the rest of the app.
 */
export type TailorRun = {
  id: string;
  /** First line or so of the job description, for display. */
  jobSnippet: string;
  /** Present when an "Evaluate match" pass ran before/alongside the tailor. */
  score: number | null;
  tailoredMarkdown: string;
  createdAt: string;
};

export type SaveTailorRunInput = {
  jobDescription: string;
  score: number | null;
  tailoredMarkdown: string;
};
