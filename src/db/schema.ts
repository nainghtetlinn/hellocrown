import { sql } from "drizzle-orm";
import {
  boolean,
  index,
  integer,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

export const eventManualStateEnum = pgEnum("event_manual_state", [
  "open",
  "closed",
]);

export const genderEnum = pgEnum("gender", ["male", "female"]);

export const events = pgTable(
  "events",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    name: text("name").notNull(),
    isFeatured: boolean("is_featured").notNull().default(false),
    startsAt: timestamp("starts_at", { withTimezone: true }),
    endsAt: timestamp("ends_at", { withTimezone: true }),
    manualState: eventManualStateEnum("manual_state"),
    hasOpenedVoting: boolean("has_opened_voting").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("events_single_featured_idx")
      .on(table.isFeatured)
      .where(sql`${table.isFeatured} = true`),
  ],
);

export const titles = pgTable(
  "titles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    gender: genderEnum("gender").notNull(),
    sortOrder: integer("sort_order").notNull().default(0),
  },
  (table) => [
    uniqueIndex("titles_event_lower_name_idx").on(
      table.eventId,
      sql`lower(${table.name})`,
    ),
    index("titles_event_sort_order_idx").on(table.eventId, table.sortOrder),
  ],
);

export const candidates = pgTable(
  "candidates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => events.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    rollNo: text("roll_no").notNull(),
    gender: genderEnum("gender").notNull(),
    photoKey: text("photo_key").notNull(),
    photoUrl: text("photo_url").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true })
      .notNull()
      .defaultNow(),
  },
  (table) => [
    uniqueIndex("candidates_event_lower_roll_no_idx").on(
      table.eventId,
      sql`lower(${table.rollNo})`,
    ),
    index("candidates_event_created_at_idx").on(table.eventId, table.createdAt),
  ],
);

export type EventRow = typeof events.$inferSelect;
export type NewEventRow = typeof events.$inferInsert;
export type TitleRow = typeof titles.$inferSelect;
export type NewTitleRow = typeof titles.$inferInsert;
export type CandidateRow = typeof candidates.$inferSelect;
export type NewCandidateRow = typeof candidates.$inferInsert;
