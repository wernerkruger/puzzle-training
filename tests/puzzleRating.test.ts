import { describe, expect, it } from "vitest";
import {
    applyPuzzleRating,
    currentRd,
    emptyPuzzleRating,
    formatPuzzleRating,
    PUZZLE_RD_MIN,
} from "../src/puzzleRating";
import { applyRushRun, rushRatingRange } from "../src/puzzleRush";

const DAY = 24 * 60 * 60 * 1000;

describe("puzzle rating", () => {
    it("goes up on a solve and down on a miss", () => {
        const start = emptyPuzzleRating();
        const won = applyPuzzleRating(start, { id: 1, rating: 1500, rd: 80 }, "correct", 0);
        const lost = applyPuzzleRating(start, { id: 1, rating: 1500, rd: 80 }, "incorrect", 0);
        expect(won.rating).toBeGreaterThan(1500);
        expect(lost.rating).toBeLessThan(1500);
        expect(won.rating - 1500).toBeCloseTo(1500 - lost.rating, 5);
        expect(won.count).toBe(1);
        expect(won.wins).toBe(1);
        expect(lost.wins).toBe(0);
        expect(won.rd).toBeLessThan(start.rd);
    });

    it("rates each puzzle only once", () => {
        const r1 = applyPuzzleRating(emptyPuzzleRating(), { id: 7, rating: 1400 }, "correct", 0);
        const r2 = applyPuzzleRating(r1, { id: 7, rating: 1400 }, "incorrect", 1000);
        expect(r2).toBe(r1);
    });

    it("rewards beating a harder puzzle more than an easier one", () => {
        const base = { ...emptyPuzzleRating(), rd: 80 };
        const hard = applyPuzzleRating(base, { id: 1, rating: 1900 }, "correct", 0);
        const easy = applyPuzzleRating(base, { id: 2, rating: 1100 }, "correct", 0);
        expect(hard.rating - 1500).toBeGreaterThan(easy.rating - 1500);
    });

    it("settles: RD shrinks to the floor and changes get small", () => {
        let r = emptyPuzzleRating();
        for (let i = 0; i < 300; i++) {
            r = applyPuzzleRating(
                r,
                { id: i, rating: 1600 },
                i % 2 === 0 ? "correct" : "incorrect",
                i,
            );
        }
        expect(r.rd).toBeCloseTo(PUZZLE_RD_MIN, 0);
        expect(Math.abs(r.lastDelta)).toBeLessThan(15);
        expect(formatPuzzleRating(r, 300)).not.toContain("?");
    });

    it("grows RD again after a long break", () => {
        const r = { ...emptyPuzzleRating(), rd: 60, lastAt: 0 };
        expect(currentRd(r, 0)).toBe(60);
        expect(currentRd(r, 180 * DAY)).toBeGreaterThan(200);
        expect(formatPuzzleRating(emptyPuzzleRating())).toBe("1500?");
    });
});

describe("puzzle rush", () => {
    it("gets harder with every puzzle", () => {
        const [a] = rushRatingRange("3min", 0);
        const [b] = rushRatingRange("3min", 20);
        expect(a).toBe(600);
        expect(b).toBeGreaterThan(a);
        expect(rushRatingRange("3min", 1000)[1]).toBeLessThanOrEqual(3100);
    });

    it("keeps the best score per mode", () => {
        let res = applyRushRun({}, "3min", 12, 1);
        expect(res.newBest).toBe(true);
        res = applyRushRun(res.records, "3min", 8, 2);
        expect(res.newBest).toBe(false);
        expect(res.records["3min"]).toEqual({ best: 12, bestAt: 1, runs: 2, totalSolved: 20 });
        res = applyRushRun(res.records, "survival", 0, 3);
        expect(res.newBest).toBe(false);
        expect(res.records.survival?.runs).toBe(1);
        expect(res.records.survival?.best).toBe(0);
    });
});
