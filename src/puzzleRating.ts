import { z } from "zod";

/**
 * Puzzle rating for a local profile, Glicko-1 style (like Lichess / Chess.com puzzle ratings).
 *
 * Every puzzle is an "opponent" with its own rating. Solving it is a win, failing it (wrong
 * move, hint, or viewing the solution) is a loss. Each puzzle id only counts once per profile,
 * so repeats — Woodpecker cycles 2–6, or the same puzzle coming up again — never move the rating.
 *
 * The rating deviation (RD) shrinks as more puzzles are rated, so early results move the rating
 * a lot and later ones settle it. RD grows back slowly while the profile doesn't train.
 */

export const PUZZLE_RATING_START = 1500;
export const PUZZLE_RD_START = 350;
export const PUZZLE_RD_MIN = 50;
export const PUZZLE_RD_MAX = 350;
/** Ratings with an RD above this are shown as provisional ("1500?"). */
export const PUZZLE_RD_PROVISIONAL = 110;
/** RD assumed for a puzzle that doesn't carry its own deviation. */
export const DEFAULT_PUZZLE_RD = 80;
/** RD growth per idle day (Glicko `c²`): roughly back to the maximum after a year away. */
const RD_GROWTH_PER_DAY = (PUZZLE_RD_MAX ** 2 - 60 ** 2) / 365;
const DAY_MS = 24 * 60 * 60 * 1000;
const Q = Math.log(10) / 400;

export const puzzleRatingSchema = z.object({
    rating: z.number(),
    rd: z.number(),
    /** Number of rated puzzles. */
    count: z.number(),
    /** Number of rated puzzles solved. */
    wins: z.number(),
    peak: z.number(),
    /** Rating change from the last rated puzzle. */
    lastDelta: z.number(),
    lastAt: z.number().optional(),
    /** Puzzle ids that already counted towards the rating. */
    ratedIds: z.array(z.number()),
});

export type PuzzleRating = z.infer<typeof puzzleRatingSchema>;

export function emptyPuzzleRating(): PuzzleRating {
    return {
        rating: PUZZLE_RATING_START,
        rd: PUZZLE_RD_START,
        count: 0,
        wins: 0,
        peak: PUZZLE_RATING_START,
        lastDelta: 0,
        ratedIds: [],
    };
}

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

export function isProvisional(r: PuzzleRating, now: number = Date.now()): boolean {
    return currentRd(r, now) > PUZZLE_RD_PROVISIONAL;
}

/** "1534" or "1534?" while still provisional. */
export function formatPuzzleRating(r: PuzzleRating, now: number = Date.now()): string {
    return `${Math.round(r.rating)}${isProvisional(r, now) ? "?" : ""}`;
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
