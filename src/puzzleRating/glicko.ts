import { DAY_MS } from "../time";
import {
    DEFAULT_PUZZLE_RD,
    PUZZLE_RD_MAX,
    PUZZLE_RD_MIN,
    type PuzzleRating,
} from "./schema";

/** RD growth per idle day (Glicko `c²`): roughly back to the maximum after a year away. */
const RD_GROWTH_PER_DAY = (PUZZLE_RD_MAX ** 2 - 60 ** 2) / 365;
const Q = Math.log(10) / 400;

function g(rd: number): number {
    return 1 / Math.sqrt(1 + (3 * Q * Q * rd * rd) / (Math.PI * Math.PI));
}

/** Expected score of a player rated `rating` against a puzzle rated `puzzleRating`. */
export function expectedScore(rating: number, puzzleRating: number, puzzleRd: number): number {
    return 1 / (1 + 10 ** ((-g(puzzleRd) * (rating - puzzleRating)) / 400));
}

/** RD after `idleMs` without rated puzzles. */
export function inflateRd(rd: number, idleMs: number): number {
    const days = Math.max(0, idleMs) / DAY_MS;
    return Math.min(PUZZLE_RD_MAX, Math.sqrt(rd * rd + RD_GROWTH_PER_DAY * days));
}

/** The RD to show right now (includes growth since the last rated puzzle). */
export function currentRd(r: PuzzleRating, now: number): number {
    return r.lastAt === undefined ? r.rd : inflateRd(r.rd, now - r.lastAt);
}

export function hasRatedPuzzle(r: PuzzleRating, puzzleId: number): boolean {
    return r.ratedIds.includes(puzzleId);
}

/**
 * Applies one puzzle result. Returns the same object when the puzzle was already rated.
 */
export function applyPuzzleRating(
    r: PuzzleRating,
    puzzle: { id: number; rating: number; rd?: number | null },
    result: "correct" | "incorrect",
    now: number,
): PuzzleRating {
    if (hasRatedPuzzle(r, puzzle.id)) return r;

    const rd = currentRd(r, now);
    const puzzleRd = puzzle.rd && puzzle.rd > 0 ? puzzle.rd : DEFAULT_PUZZLE_RD;
    const gj = g(puzzleRd);
    const e = expectedScore(r.rating, puzzle.rating, puzzleRd);
    const s = result === "correct" ? 1 : 0;
    const d2 = 1 / (Q * Q * gj * gj * e * (1 - e));
    const denom = 1 / (rd * rd) + 1 / d2;
    const rating = r.rating + (Q / denom) * gj * (s - e);
    const newRd = Math.min(PUZZLE_RD_MAX, Math.max(PUZZLE_RD_MIN, Math.sqrt(1 / denom)));
    const rounded = Math.round(rating * 10) / 10;

    return {
        rating: rounded,
        rd: newRd,
        count: r.count + 1,
        wins: r.wins + s,
        peak: Math.max(r.peak, rounded),
        lastDelta: Math.round(rounded) - Math.round(r.rating),
        lastAt: now,
        ratedIds: [...r.ratedIds, puzzle.id],
    };
}
