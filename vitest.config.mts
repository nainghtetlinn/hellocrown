import fs from "node:fs";
import path from "node:path";
import { defineConfig } from "vitest/config";

function hasDedicatedTestDbUrl(): boolean {
  if (process.env.TEST_DATABASE_URL?.trim()) return true;
  const envPath = path.resolve(import.meta.dirname, ".env");
  if (!fs.existsSync(envPath)) return false;
  return fs
    .readFileSync(envPath, "utf8")
    .split(/\r?\n/)
    .some((line) => /^\s*TEST_DATABASE_URL\s*=\s*\S+/.test(line));
}

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname, "./src"),
    },
  },
  test: {
    environment: "node",
    include: ["tests/**/*.test.ts", "src/**/*.test.ts"],
    setupFiles: ["./tests/setup.ts"],
    // Per-file schemas allow parallel runs on the fallback DB URL;
    // a dedicated TEST_DATABASE_URL shares the public schema, so run sequentially.
    fileParallelism: !hasDedicatedTestDbUrl(),
    testTimeout: 20_000,
    hookTimeout: 20_000,
  },
});
