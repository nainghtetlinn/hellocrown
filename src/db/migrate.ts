import { migrate } from "drizzle-orm/postgres/migrator";
import { createDb } from "./index";

export async function runMigrations(
  connectionString: string,
  options?: {
    migrationsFolder?: string;
    migrationsSchema?: string;
    migrationsTable?: string;
  },
) {
  const db = createDb(connectionString);
  try {
    await migrate(db, {
      migrationsFolder: options?.migrationsFolder ?? "./drizzle",
      ...(options?.migrationsSchema
        ? { migrationsSchema: options.migrationsSchema }
        : {}),
      ...(options?.migrationsTable
        ? { migrationsTable: options.migrationsTable }
        : {}),
    });
  } finally {
    await db.$client.end?.();
  }
}
