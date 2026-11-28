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
