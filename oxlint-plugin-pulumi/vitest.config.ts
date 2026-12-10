import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    globalSetup: ["./test/global-setup.ts"],
    // each test spawns oxlint, which builds a TypeScript program
    testTimeout: 60_000,
  },
});
