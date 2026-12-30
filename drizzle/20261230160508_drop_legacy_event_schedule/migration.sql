ALTER TABLE "events" DROP COLUMN "starts_at";--> statement-breakpoint
ALTER TABLE "events" DROP COLUMN "manual_state";--> statement-breakpoint
DROP TYPE "event_manual_state";