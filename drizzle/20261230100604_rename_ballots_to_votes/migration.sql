ALTER TABLE "ballots" RENAME TO "votes";--> statement-breakpoint
ALTER TABLE "title_choices" RENAME COLUMN "ballot_id" TO "vote_id";--> statement-breakpoint
ALTER INDEX "title_choices_ballot_title_idx" RENAME TO "title_choices_vote_title_idx";--> statement-breakpoint
ALTER INDEX "ballots_event_voter_ip_idx" RENAME TO "votes_event_voter_ip_idx";