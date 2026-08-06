type MammothBrowser = typeof import("mammoth/mammoth.browser");

/**
 * Extract plain text from an uploaded .docx file, entirely in the browser.
 *
 * Uses mammoth's prebuilt browser bundle (not the Node entry point, which expects
 * Node's Buffer) and is dynamically imported so the ~500kB dependency never ships
 * to visitors who don't touch this feature.
 */
export const extractTextFromDocx = async (file: File): Promise<string> => {
  const mod = (await import("mammoth/mammoth.browser")) as
    | MammothBrowser
    | { default: MammothBrowser };
  // The bundle is a browserify UMD build with no `__esModule` marker; depending
  // on how the bundler interops it, its exports can land at the top level or
  // nested under `.default`. Handle both rather than guessing.
  const mammoth = "default" in mod ? mod.default : mod;

  const arrayBuffer = await file.arrayBuffer();
  const result = await mammoth.extractRawText({ arrayBuffer });

  return result.value;
};
