import { describe, expect, it } from "vitest";
import { rankTitleCandidates } from "@/lib/events/results";

function candidate(id: string, name: string, voteCount: number) {
  return {
    candidateId: id,
    name,
    rollNo: `1CS-${id}`,
    photoUrl: `https://storage.test.local/${id}.png`,
    voteCount,
  };
}

describe("rankTitleCandidates", () => {
  it("sorts descending and assigns shared competition ranks for ties", () => {
    const ranked = rankTitleCandidates([
      candidate("4", "Dan", 0),
      candidate("2", "Ben", 2),
      candidate("1", "Aaron", 5),
      candidate("3", "Carl", 2),
    ]);

    expect(
      ranked.map((c) => ({
        name: c.name,
        voteCount: c.voteCount,
        rank: c.rank,
        isTied: c.isTied,
      })),
    ).toEqual([
      { name: "Aaron", voteCount: 5, rank: 1, isTied: false },
      { name: "Ben", voteCount: 2, rank: 2, isTied: true },
      { name: "Carl", voteCount: 2, rank: 2, isTied: true },
      { name: "Dan", voteCount: 0, rank: 4, isTied: false },
    ]);
  });

  it("handles tied leaders, zero-vote ties, and a single candidate", () => {
    const tiedAtTop = rankTitleCandidates([
      candidate("2", "Eve", 3),
      candidate("1", "Alice", 3),
      candidate("3", "May", 0),
      candidate("4", "Su", 0),
    ]);

    expect(
      tiedAtTop.map((c) => ({ name: c.name, rank: c.rank, isTied: c.isTied })),
    ).toEqual([
      { name: "Alice", rank: 1, isTied: true },
      { name: "Eve", rank: 1, isTied: true },
      { name: "May", rank: 3, isTied: true },
      { name: "Su", rank: 3, isTied: true },
    ]);

    const solo = rankTitleCandidates([candidate("1", "Solo", 0)]);
    expect(solo.map((c) => ({ rank: c.rank, isTied: c.isTied }))).toEqual([
      { rank: 1, isTied: false },
    ]);
  });
});
