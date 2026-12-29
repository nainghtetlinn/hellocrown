CREATE TABLE "candidates" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"event_id" uuid NOT NULL,
	"name" text NOT NULL,
	"roll_no" text NOT NULL,
	"gender" "gender" NOT NULL,
	"photo_key" text NOT NULL,
	"photo_url" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE UNIQUE INDEX "candidates_event_lower_roll_no_idx" ON "candidates" ("event_id",lower("roll_no"));--> statement-breakpoint
CREATE INDEX "candidates_event_created_at_idx" ON "candidates" ("event_id","created_at");--> statement-breakpoint
ALTER TABLE "candidates" ADD CONSTRAINT "candidates_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE;