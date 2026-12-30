import type { CandidateSummary } from "./service";

export type SerializedCandidate = Omit<
  CandidateSummary,
  "createdAt" | "updatedAt"
> & {
  createdAt: string;
  updatedAt: string;
};

export function serializeCandidate(
  candidate: CandidateSummary,
): SerializedCandidate {
  return {
    ...candidate,
    createdAt: candidate.createdAt.toISOString(),
    updatedAt: candidate.updatedAt.toISOString(),
  };
}
