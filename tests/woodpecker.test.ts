import { describe, expect, it } from "vitest";
import {
    addPuzzleToSet,
    nextPuzzleRatingRange,
    advanceSeries,
    completedPuzzles,
    createSeries,
    cycleStats,
    DAY_MS,
    finishFirstCycleEarly,
    recordAttempt,
    seriesPhase,
    type WoodpeckerSeries,
    woodpeckerSeriesSchema,
} from "../src/woodpecker";

const T0 = Date.UTC(2026, 0, 1);
const p = (id: number, rating = 1500) => ({
    id,
    fen: "8/8/8/8/8/8/8/8 w - - 0 1",
    moves: ["a1a2"],
    rating,
});

function seriesWith(n: number, attempted: number): WoodpeckerSeries {
    let s = createSeries({
        id: "s",
        user: "u",
        name: "test",
        db: "db",
        theme: null,
        now: T0,
    });
    for (let i = 0; i < n; i++) {
        s = addPuzzleToSet(s, p(i));
        if (i < attempted) s = recordAttempt(s, i, i % 2 ? "incorrect" : "correct", 1000, T0 + i);
    }
    return s;
}

describe("woodpecker series", () => {
    it("cycle 1 runs 28 days and freezes the attempted set", () => {
        const s = seriesWith(5, 4); // 5th puzzle fetched but never attempted
        expect(seriesPhase(s, T0 + 27 * DAY_MS).kind).toBe("active");
        const after = advanceSeries(s, T0 + 28 * DAY_MS + 1);
        expect(after.puzzles).toHaveLength(4);
        expect(seriesPhase(after, T0 + 28 * DAY_MS + 1)).toMatchObject({ kind: "frozen" });
    });

    it("opens a 14-day cycle 2 after the 24h freeze", () => {
        const s = seriesWith(3, 3);
        const now = T0 + 29 * DAY_MS;
        const phase = seriesPhase(s, now);
        expect(phase.kind).toBe("active");
        if (phase.kind !== "active") return;
        expect(phase.cycle.index).toBe(1);
        expect(phase.cycle.startAt).toBe(T0 + 29 * DAY_MS);
        expect(phase.cycle.deadline - phase.cycle.startAt).toBe(14 * DAY_MS);
    });

    it("finishing all puzzles ends the cycle early and starts the freeze from then", () => {
        let s = finishFirstCycleEarly(seriesWith(2, 2), T0 + DAY_MS);
        const c2start = T0 + 2 * DAY_MS;
        s = advanceSeries(s, c2start);
        s = recordAttempt(s, 0, "correct", 500, c2start + 10);
        s = recordAttempt(s, 1, "correct", 500, c2start + 20);
        const phase = seriesPhase(s, c2start + 30);
        expect(phase).toMatchObject({
            kind: "frozen",
            until: c2start + 20 + DAY_MS,
            nextCycleIndex: 2,
        });
    });

    it("running out of time is not a failure: progress is kept and the series continues", () => {
        let s = finishFirstCycleEarly(seriesWith(4, 4), T0);
        const c2start = T0 + DAY_MS;
        s = recordAttempt(s, 0, "correct", 500, c2start + 1);
        // 14 days pass: cycle 2 ends with 1/4 done, freeze, then 7-day cycle 3 opens.
        const now = c2start + 15 * DAY_MS + 1;
        const stats = cycleStats(s, now);
        expect(stats[1]).toMatchObject({
            attempted: 1,
            total: 4,
            endReason: "deadline",
            status: "done",
        });
        const phase = seriesPhase(s, now);
        expect(phase.kind).toBe("active");
        if (phase.kind === "active") expect(phase.cycle.index).toBe(2);
    });

    it("advances through all six cycles while away and completes", () => {
        const s = advanceSeries(seriesWith(3, 3), T0 + 365 * DAY_MS);
        expect(s.cycles).toHaveLength(6);
        expect(s.completedAt).not.toBeNull();
        expect(seriesPhase(s, T0 + 365 * DAY_MS).kind).toBe("completed");
    });

    it("only the first result per puzzle counts", () => {
        let s = seriesWith(1, 0);
        s = recordAttempt(s, 0, "incorrect", 100, T0 + 1);
        s = recordAttempt(s, 0, "correct", 100, T0 + 2);
        expect(cycleStats(s, T0 + 3)[0]).toMatchObject({ attempted: 1, correct: 0 });
    });

    it("starts around 1500, gets harder after correct answers and holds after a miss", () => {
        let s = seriesWith(0, 0);
        expect(nextPuzzleRatingRange(s)).toEqual([1450, 1550]);
        s = addPuzzleToSet(s, p(1));
        s = recordAttempt(s, 0, "correct", 100, T0 + 1);
        expect(s.targetRating).toBe(1525);
        s = addPuzzleToSet(s, p(2));
        s = recordAttempt(s, 1, "incorrect", 100, T0 + 2);
        expect(s.targetRating).toBe(1525);
        s = addPuzzleToSet(s, p(3));
        s = recordAttempt(s, 2, "correct", 100, T0 + 3);
        expect(s.targetRating).toBe(1550);
    });

    it("after a miss the next puzzle is never rated above the missed one", () => {
        let s = seriesWith(0, 0);
        s = addPuzzleToSet(s, p(1, 1480));
        s = recordAttempt(s, 0, "incorrect", 100, T0 + 1);
        expect(s.targetRating).toBe(1500);
        expect(nextPuzzleRatingRange(s)).toEqual([1430, 1480]);
        // Widening only goes down.
        expect(nextPuzzleRatingRange(s, 400)[1]).toBe(1480);
        // A solve lifts the cap again.
        s = addPuzzleToSet(s, p(2, 1470));
        s = recordAttempt(s, 1, "correct", 100, T0 + 2);
        expect(s.maxNextRating).toBeNull();
        expect(nextPuzzleRatingRange(s)).toEqual([1475, 1575]);
    });

    it("three misses in a row drop the next puzzle by 100", () => {
        let s = seriesWith(0, 0);
        s = addPuzzleToSet(s, p(1, 1520));
        s = recordAttempt(s, 0, "incorrect", 100, T0 + 1);
        s = addPuzzleToSet(s, p(2, 1510));
        s = recordAttempt(s, 1, "incorrect", 100, T0 + 2);
        expect(s.targetRating).toBe(1500);
        s = addPuzzleToSet(s, p(3, 1490));
        s = recordAttempt(s, 2, "incorrect", 100, T0 + 3);
        expect(s.targetRating).toBe(1390);
        expect(s.missStreak).toBe(0);
        expect(nextPuzzleRatingRange(s)).toEqual([1340, 1440]);
    });

    it("lists attempted puzzles with their result in each cycle", () => {
        let s = seriesWith(3, 2); // puzzle 2 fetched but not attempted yet
        let done = completedPuzzles(s);
        expect(done.map((d) => d.index)).toEqual([0, 1]);
        expect(done[0]!.results).toEqual([expect.objectContaining({ result: "correct" })]);
        expect(done[1]!.last.result).toBe("incorrect");

        s = finishFirstCycleEarly(s, T0 + DAY_MS);
        s = advanceSeries(s, T0 + 2 * DAY_MS + 1);
        s = recordAttempt(s, 1, "correct", 500, T0 + 2 * DAY_MS + 2);
        done = completedPuzzles(s);
        expect(done).toHaveLength(2);
        expect(done[1]!.results.map((r) => r?.result ?? null)).toEqual(["incorrect", "correct"]);
        expect(done[1]!.last.result).toBe("correct");
        expect(done[0]!.results.map((r) => r?.result ?? null)).toEqual(["correct", null]);
    });

    it("old saved series without the new fields still load", () => {
        const { missStreak, maxNextRating, ...legacy } = seriesWith(1, 1);
        const parsed = woodpeckerSeriesSchema.parse(legacy);
        expect(parsed.missStreak).toBe(0);
        expect(parsed.maxNextRating).toBeNull();
    });
});
