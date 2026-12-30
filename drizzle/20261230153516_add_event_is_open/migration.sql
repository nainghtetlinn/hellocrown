ALTER TABLE "events" ADD COLUMN "is_open" boolean DEFAULT false NOT NULL;--> statement-breakpoint
UPDATE "events" SET "is_open" = true WHERE "manual_state" = 'open';