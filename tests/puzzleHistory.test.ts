import { describe, expect, it } from "vitest";
import { appendPuzzleHistory, type PuzzleHistoryEntry } from "../src/puzzleHistory";

const entry = (id: number): PuzzleHistoryEntry => ({
    id,
    rating: 1500,
    fen: "8/8/8/8/8/8/8/K6k w - - 0 1",
    moves: ["a1a2"],
    solved: true,
    timeMs: 1000,
    at: id,
    source: "puzzles",
});

describe("appendPuzzleHistory", () => {
    it("appends attempts in order", () => {
        const s = appendPuzzleHistory(
            appendPuzzleHistory({}, "Werner", entry(1)),
            "Werner",
            entry(2),
        );
        expect(s.Werner.map((e) => e.id)).toEqual([1, 2]);
    });

    it("matches an existing profile case-insensitively", () => {
        const s = appendPuzzleHistory({ Werner: [entry(1)] }, " werner ", entry(2));
        expect(Object.keys(s)).toEqual(["Werner"]);
        expect(s.Werner).toHaveLength(2);
    });
});
