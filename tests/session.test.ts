import { describe, expect, it } from "vitest";
import { emptyProfile } from "../src/profileStore";
import {
    addWoodpeckerSeries,
    finishRushRun,
    recordRushPuzzle,
    recordWoodpeckerAttempt,
} from "../src/session";
import { addPuzzleToSet, createSeries, DAY_MS, finishFirstCycleEarly } from "../src/woodpecker";

const FEN = "8/8/8/8/8/8/8/K6k w - - 0 1";
const puzzle = (id: number, rating = 1500) => ({ id, fen: FEN, moves: ["a1a2"], rating });

function profileWithSeries(ids: number[], now = 0) {
    let series = createSeries({ id: "s1", user: "W", name: "Set", db: "lichess", theme: null, now });
    for (const id of ids) series = addPuzzleToSet(series, puzzle(id));
    return addWoodpeckerSeries(emptyProfile("W"), series);
}

describe("recordWoodpeckerAttempt", () => {
    it("records the attempt in the series, the history and the rating", () => {
        const p = recordWoodpeckerAttempt(profileWithSeries([11, 12]), "s1", 0, true, 900, 1000);
        expect(p.woodpecker[0]!.cycles[0]!.attempts["0"]).toEqual({
            result: "correct",
            timeMs: 900,
            at: 1000,
        });
        expect(p.history).toHaveLength(1);
        expect(p.history[0]).toMatchObject({ id: 11, solved: true, source: "woodpecker", at: 1000 });
        expect(p.rating.count).toBe(1);
        expect(p.rating.ratedIds).toEqual([11]);
    });

    it("ignores a second result for the same puzzle in the same cycle", () => {
        let p = recordWoodpeckerAttempt(profileWithSeries([11]), "s1", 0, true, 900, 1000);
        const rating = p.rating;
        p = recordWoodpeckerAttempt(p, "s1", 0, false, 900, 2000);
        expect(p.history).toHaveLength(1);
        expect(p.rating).toBe(rating);
        expect(p.woodpecker[0]!.cycles[0]!.attempts["0"]!.result).toBe("correct");
    });

    it("ignores attempts outside the set, for unknown series, and while frozen", () => {
        const start = profileWithSeries([11]);
        expect(recordWoodpeckerAttempt(start, "s1", 5, false, 1, 1000).history).toEqual([]);
        expect(recordWoodpeckerAttempt(start, "nope", 0, false, 1, 1000)).toBe(start);

        let p = recordWoodpeckerAttempt(start, "s1", 0, true, 1, 1000);
        p = { ...p, woodpecker: [finishFirstCycleEarly(p.woodpecker[0]!, 2000)] };
        const frozen = recordWoodpeckerAttempt(p, "s1", 0, false, 1, 2000 + DAY_MS - 1);
        expect(frozen.history).toHaveLength(1);
    });

    it("replays count in cycle 2 but do not rate the puzzle again", () => {
        let p = recordWoodpeckerAttempt(profileWithSeries([11]), "s1", 0, true, 1, 1000);
        p = { ...p, woodpecker: [finishFirstCycleEarly(p.woodpecker[0]!, 2000)] };
        p = recordWoodpeckerAttempt(p, "s1", 0, false, 1, 2000 + DAY_MS);
        expect(p.history.map((h) => [h.solved, h.source])).toEqual([
            [true, "woodpecker"],
            [false, "woodpecker"],
        ]);
        expect(p.rating.count).toBe(1);
        expect(p.woodpecker[0]!.cycles[1]!.attempts["0"]!.result).toBe("incorrect");
    });

    it("rejects a duplicate series id", () => {
        const p = profileWithSeries([11]);
        expect(() => addWoodpeckerSeries(p, p.woodpecker[0]!)).toThrow();
    });
});

describe("Puzzle Rush in a profile", () => {
    it("adds Rush puzzles to the history without rating them", () => {
        const p = recordRushPuzzle(emptyProfile("W"), puzzle(5), false, 3000, 1000);
        expect(p.history[0]).toMatchObject({ id: 5, solved: false, source: "rush" });
        expect(p.rating).toEqual(emptyProfile("W").rating);
    });

    it("keeps Rush records per mode", () => {
        const first = finishRushRun(emptyProfile("W"), "3min", 12, 1000);
        expect(first.newBest).toBe(true);
        const second = finishRushRun(first.profile, "3min", 8, 2000);
        expect(second.newBest).toBe(false);
        expect(second.profile.rush["3min"]).toEqual({ best: 12, bestAt: 1000, runs: 2, totalSolved: 20 });
    });
});
