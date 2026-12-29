import { drizzle } from "drizzle-orm/postgres";

export function createDb(connectionString: string) {
  return drizzle({
    connection: connectionString,
  });
}

export type Database = ReturnType<typeof createDb>;

let cachedDb: Database | null = null;

export function getDb(): Database {
  if (cachedDb) return cachedDb;
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error("DATABASE_URL is not configured");
  }
  cachedDb = createDb(connectionString);
  return cachedDb;
}
