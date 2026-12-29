import { sql } from "drizzle-orm";
import { createDb, type Database } from "@/db";
import { runMigrations } from "@/db/migrate";
import { candidates, events, titles } from "@/db/schema";
import type { SessionInfo, SessionUser } from "@/lib/auth/admin-guard";
import type { EventManualState } from "@/lib/events/state-machine";
import type {
  ObjectStorage,
  PutObjectInput,
  StoredObject,
} from "@/lib/storage/types";
import type { Gender } from "@/lib/titles/constants";

const SAFE_SCHEMA_RE = /^[a-z_][a-z0-9_]*$/;

export type FakeStorage = ObjectStorage & {
  objects: Map<string, { body: Uint8Array; contentType: string }>;
  putCalls: PutObjectInput[];
  deleteCalls: string[];
};

export function createFakeStorage(
  baseUrl = "https://storage.test.local",
): FakeStorage {
  const objects = new Map<string, { body: Uint8Array; contentType: string }>();
  const putCalls: PutObjectInput[] = [];
  const deleteCalls: string[] = [];

  return {
    objects,
    putCalls,
    deleteCalls,
    getPublicUrl(key: string) {
      return `${baseUrl}/${key}`;
    },
    async put(input: PutObjectInput): Promise<StoredObject> {
      putCalls.push(input);
      objects.set(input.key, {
        body: new Uint8Array(input.body),
        contentType: input.contentType,
      });
      return {
        key: input.key,
        url: `${baseUrl}/${input.key}`,
      };
    },
    async delete(key: string): Promise<void> {
      deleteCalls.push(key);
      objects.delete(key);
    },
  };
}

export function adminSession(overrides?: Partial<SessionUser>): {
  user: SessionUser;
} {
  return {
    user: {
      id: "00000000-0000-4000-8000-000000000001",
      email: "admin@hellocrown.test",
      name: "Test Admin",
      role: "admin",
      ...overrides,
    },
  };
}

export function nonAdminSession(overrides?: Partial<SessionUser>): {
  user: SessionUser;
} {
  return {
    user: {
      id: "00000000-0000-4000-8000-000000000002",
      email: "non-admin@hellocrown.test",
      name: "Non-Admin Account",
      role: "user",
      ...overrides,
    },
  };
}

export type TestDatabaseTarget = {
  connectionString: string;
  adminConnectionString?: string;
  schemaName: string;
  usingDedicatedUrl: boolean;
};

export function resolveTestDatabaseTarget(
  schemaName = "test",
): TestDatabaseTarget {
  if (!SAFE_SCHEMA_RE.test(schemaName)) {
    throw new Error(`Invalid Postgres schema name: ${schemaName}`);
  }

  const dedicatedUrl = process.env.TEST_DATABASE_URL?.trim();
  if (dedicatedUrl) {
    return {
      connectionString: dedicatedUrl,
      schemaName: "public",
      usingDedicatedUrl: true,
    };
  }

  const fallbackUrl = process.env.DATABASE_URL_UNPOOLED?.trim();
  if (!fallbackUrl) {
    throw new Error(
      "TEST_DATABASE_URL or DATABASE_URL_UNPOOLED must be set to run integration tests",
    );
  }

  const url = new URL(fallbackUrl);
  const existingOptions = url.searchParams.get("options")?.trim();
  const searchPathOption = `-c search_path=${schemaName}`;
  url.searchParams.set(
    "options",
    existingOptions
      ? `${existingOptions} ${searchPathOption}`
      : searchPathOption,
  );
  return {
    connectionString: url.toString(),
    adminConnectionString: fallbackUrl,
    schemaName,
    usingDedicatedUrl: false,
  };
}

export type TestContext = {
  db: Database;
  schemaName: string;
  usingDedicatedUrl: boolean;
  storage: FakeStorage;
  session: SessionInfo;
  now: Date;
  clientIp: string;
  close: () => Promise<void>;
};

export async function createTestContext(
  overrides: {
    schemaName?: string;
    storage?: FakeStorage;
    session?: SessionInfo;
    now?: Date;
    clientIp?: string;
  } = {},
): Promise<TestContext> {
  const target = resolveTestDatabaseTarget(overrides.schemaName);

  if (!target.usingDedicatedUrl && target.adminConnectionString) {
    const adminDb = createDb(target.adminConnectionString);
    try {
      await adminDb.execute(
        sql.raw(`CREATE SCHEMA IF NOT EXISTS "${target.schemaName}"`),
      );
    } finally {
      await adminDb.$client.end?.();
    }
  }

  await runMigrations(target.connectionString, {
    migrationsFolder: "./drizzle",
    migrationsSchema: target.usingDedicatedUrl ? "drizzle" : target.schemaName,
  });

  const db = createDb(target.connectionString);

  return {
    db,
    schemaName: target.schemaName,
    usingDedicatedUrl: target.usingDedicatedUrl,
    storage: overrides.storage ?? createFakeStorage(),
    session:
      "session" in overrides ? (overrides.session ?? null) : adminSession(),
    now: overrides.now ?? new Date("2026-12-01T12:00:00.000Z"),
    clientIp: overrides.clientIp ?? "203.0.113.10",
    async close() {
      await db.$client.end?.();
    },
  };
}

export async function seedEventFixture(
  db: Database,
  input: {
    name?: string;
    isFeatured?: boolean;
    startsAt?: Date | null;
    endsAt?: Date | null;
    manualState?: EventManualState;
    hasOpenedVoting?: boolean;
    now?: Date;
    titles: Array<{ name: string; gender: Gender }>;
    candidates: Array<{ name: string; rollNo: string; gender: Gender }>;
  },
) {
  const now = input.now ?? new Date("2026-12-01T12:00:00.000Z");

  return await db.transaction(async (tx) => {
    const [event] = await tx
      .insert(events)
      .values({
        name: input.name ?? "2026-2027 Fresher Welcome",
        isFeatured: input.isFeatured ?? false,
        startsAt: input.startsAt ?? null,
        endsAt: input.endsAt ?? null,
        manualState: input.manualState ?? null,
        hasOpenedVoting: input.hasOpenedVoting ?? false,
        createdAt: now,
        updatedAt: now,
      })
      .returning();

    const insertedTitles =
      input.titles.length > 0
        ? await tx
            .insert(titles)
            .values(
              input.titles.map((title, index) => ({
                eventId: event.id,
                name: title.name,
                gender: title.gender,
                sortOrder: index,
              })),
            )
            .returning()
        : [];

    const insertedCandidates =
      input.candidates.length > 0
        ? await tx
            .insert(candidates)
            .values(
              input.candidates.map((candidate, index) => ({
                eventId: event.id,
                name: candidate.name,
                rollNo: candidate.rollNo,
                gender: candidate.gender,
                photoKey: `events/${event.id}/candidate-${index + 1}.png`,
                photoUrl: `https://storage.test.local/${event.id}/candidate-${index + 1}.png`,
                createdAt: new Date(now.getTime() + index),
                updatedAt: new Date(now.getTime() + index),
              })),
            )
            .returning()
        : [];

    return {
      event,
      titles: insertedTitles,
      candidates: insertedCandidates,
    };
  });
}
