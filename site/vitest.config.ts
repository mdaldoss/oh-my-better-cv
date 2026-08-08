import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Deliberately narrow: only the pure-function layer (utils/ai, utils/experience,
// the Supabase row-mapping helpers) is unit tested. Those modules are written
// without Nuxt auto-imports specifically so they run in plain Node here, without
// needing @nuxt/test-utils or a Vue Test Utils component harness.
export default defineConfig({
  test: {
    environment: "node",
    include: ["test/**/*.test.ts"]
  },
  resolve: {
    alias: {
      "~": fileURLToPath(new URL("./src", import.meta.url))
    }
  }
});
