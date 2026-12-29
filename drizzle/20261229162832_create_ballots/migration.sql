CREATE TABLE "ballots" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"event_id" uuid NOT NULL,
	"voter_ip" text NOT NULL,
	"submitted_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "title_choices" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
	"ballot_id" uuid NOT NULL,
	"event_id" uuid NOT NULL,
	"title_id" uuid NOT NULL,
	"candidate_id" uuid NOT NULL
);
--> statement-breakpoint
CREATE INDEX "ballots_event_voter_ip_idx" ON "ballots" ("event_id","voter_ip");--> statement-breakpoint
CREATE UNIQUE INDEX "title_choices_ballot_title_idx" ON "title_choices" ("ballot_id","title_id");--> statement-breakpoint
CREATE INDEX "title_choices_event_title_candidate_idx" ON "title_choices" ("event_id","title_id","candidate_id");--> statement-breakpoint
ALTER TABLE "ballots" ADD CONSTRAINT "ballots_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "title_choices" ADD CONSTRAINT "title_choices_ballot_id_ballots_id_fkey" FOREIGN KEY ("ballot_id") REFERENCES "ballots"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "title_choices" ADD CONSTRAINT "title_choices_event_id_events_id_fkey" FOREIGN KEY ("event_id") REFERENCES "events"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "title_choices" ADD CONSTRAINT "title_choices_title_id_titles_id_fkey" FOREIGN KEY ("title_id") REFERENCES "titles"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "title_choices" ADD CONSTRAINT "title_choices_candidate_id_candidates_id_fkey" FOREIGN KEY ("candidate_id") REFERENCES "candidates"("id") ON DELETE CASCADE;