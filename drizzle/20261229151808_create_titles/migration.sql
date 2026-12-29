CREATE TYPE "gender" AS ENUM('male', 'female');--> statement-breakpoint
CREATE TABLE "titles" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"gender" "gender" NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "titles_event_lower_name_idx" ON "titles" ("event_id",lower("name"));--> statement-breakpoint
CREATE INDEX "titles_event_sort_order_idx" ON "titles" ("event_id","sort_order");--> statement-breakpoint
ALTER TABLE "titles" ADD CONSTRAINT "titles_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE;