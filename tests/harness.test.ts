import { sql } from "drizzle-orm";
import { afterEach, describe, expect, it } from "vitest";
import {
  createFakeStorage,
  createTestContext,
  nonAdminSession,
  resolveTestDatabaseTarget,
} from "./harness";

describe("test harness & Postgres migrations", () => {
  const originalTestDbUrl = process.env.TEST_DATABASE_URL;

  afterEach(() => {
    if (originalTestDbUrl === undefined) {
      delete process.env.TEST_DATABASE_URL;
    } else {
      process.env.TEST_DATABASE_URL = originalTestDbUrl;
    }
  });

  it("prefers TEST_DATABASE_URL when configured and rejects unsafe schema names", () => {
    process.env.TEST_DATABASE_URL =
      "postgresql://user:pass@localhost:5432/testdb";
    expect(resolveTestDatabaseTarget()).toEqual({
      connectionString: "postgresql://user:pass@localhost:5432/testdb",
      schemaName: "public",
      usingDedicatedUrl: true,
    });

    expect(() => resolveTestDatabaseTarget("test; DROP SCHEMA public")).toThrow(
      /Invalid Postgres schema name/,
    );
  });

  it("applies migrations against the isolated test schema and injects session, storage, now, and clientIp", async () => {
    const fixedNow = new Date("2026-12-29T10:00:00.000Z");
    const customSession = nonAdminSession({
      email: "other-account@hellocrown.test",
    });
    const storage = createFakeStorage();

    const ctx = await createTestContext({
      schemaName: "test_harness",
      session: customSession,
      storage,
      now: fixedNow,
      clientIp: "198.51.100.42",
    });

    try {
      const expectedMigrationsSchema = ctx.usingDedicatedUrl
        ? "drizzle"
        : ctx.schemaName;
      if (!ctx.usingDedicatedUrl) {
        const searchPathResult = await ctx.db.execute(sql`SHOW search_path`);
        expect(searchPathResult.rows[0]).toEqual({
          search_path: ctx.schemaName,
        });
      }

      const migrationsTableCheck = await ctx.db.execute(sql`
        SELECT COUNT(*)::int AS count
        FROM information_schema.tables
        WHERE table_schema = ${expectedMigrationsSchema}
          AND table_name = '__drizzle_migrations'
      `);
      expect(migrationsTableCheck.rows[0]).toEqual({ count: 1 });

      expect(ctx.session).toEqual(customSession);
      expect(ctx.now).toEqual(fixedNow);
      expect(ctx.clientIp).toBe("198.51.100.42");

      const stored = await ctx.storage.put({
        key: "candidates/test.png",
        body: new Uint8Array([1, 2, 3]),
        contentType: "image/png",
      });
      expect(stored.key).toBe("candidates/test.png");
      expect(ctx.storage.objects.has("candidates/test.png")).toBe(true);
      expect(ctx.storage.putCalls).toHaveLength(1);

      await ctx.storage.delete("candidates/test.png");
      expect(ctx.storage.objects.has("candidates/test.png")).toBe(false);
      expect(ctx.storage.deleteCalls).toEqual(["candidates/test.png"]);
    } finally {
      await ctx.close();
    }
  });
});
