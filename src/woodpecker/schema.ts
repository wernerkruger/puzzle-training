import { z } from "zod";
import { DAY_MS } from "../time";

/**
 * Woodpecker Method training.
 *
 * A series is one fixed set of puzzles solved in repeated cycles of shrinking length:
 * 28 → 14 → 7 → 4 → 2 → 1 days, with a 24‑hour freeze after each cycle.
 *
 * - Cycle 1 builds the set: every puzzle the user attempts within the first 4 weeks is added.
 *   When the 4 weeks are up (or the user finishes cycle 1 early) the set is frozen.
 * - Cycles 2–6 replay exactly the same puzzles in the same order. A cycle ends when every
 *   puzzle has been attempted or when its time runs out — running out is not a failure, we just
 *   record how far the user got and move on.
 * - Each puzzle gets one attempt per cycle (first move wrong = incorrect).
 *
 * All transitions are derived from timestamps, so a series advances correctly even when the
 * app was closed for days (see `advanceSeries`).
 */

export const FREEZE_MS = DAY_MS;
export const CYCLE_DAYS = [28, 14, 7, 4, 2, 1] as const;
export const CYCLE_COUNT = CYCLE_DAYS.length;

/**
 * Puzzle selection in cycle 1 is adaptive: start around `WOODPECKER_START_RATING`, raise the
 * level by `RATING_STEP` after every puzzle solved first time. Puzzles are drawn from
 * ±`RATING_WINDOW` around the current level.
 *
 * After a miss the next puzzle is never rated higher than the one just missed (it is drawn from
 * a similar‑strength band at or just below it). After `MISS_STREAK_LIMIT` misses in a row the
 * level drops by `MISS_STREAK_DROP` below the last missed puzzle and the streak starts over.
 */
export const WOODPECKER_START_RATING = 1500;
export const RATING_STEP = 25;
export const RATING_WINDOW = 50;
export const MISS_STREAK_LIMIT = 3;
export const MISS_STREAK_DROP = 100;
export const MIN_RATING = 400;
export const MAX_RATING = 3200;

export const woodpeckerPuzzleSchema = z.object({
    id: z.number(),
    fen: z.string(),
    moves: z.array(z.string()),
    rating: z.number(),
});
export type WoodpeckerPuzzle = z.infer<typeof woodpeckerPuzzleSchema>;

export const woodpeckerAttemptSchema = z.object({
    result: z.enum(["correct", "incorrect"]),
    timeMs: z.number(),
    at: z.number(),
});
export type WoodpeckerAttempt = z.infer<typeof woodpeckerAttemptSchema>;

export const woodpeckerCycleSchema = z.object({
    /** 0‑based cycle number (0 = the 4‑week cycle). */
    index: z.number(),
    startAt: z.number(),
    deadline: z.number(),
    endedAt: z.number().nullable(),
    endReason: z.enum(["completed", "deadline", "manual"]).nullable(),
    /** Attempts keyed by puzzle index in `series.puzzles`. */
    attempts: z.record(z.string(), woodpeckerAttemptSchema),
});
export type WoodpeckerCycle = z.infer<typeof woodpeckerCycleSchema>;

export const woodpeckerSeriesSchema = z.object({
    id: z.string(),
    user: z.string(),
    name: z.string(),
    createdAt: z.number(),
    /** Puzzle database used to build the set in cycle 1. */
    db: z.string(),
    /** Current difficulty level while building the set in cycle 1. */
    targetRating: z.number().default(WOODPECKER_START_RATING),
    /** Consecutive misses in cycle 1 (resets on a solve or after a streak drop). */
    missStreak: z.number().default(0),
    /** After a miss: the next new puzzle may not be rated above this. Null after a solve. */
    maxNextRating: z.number().nullable().default(null),
    /** Legacy (fixed range) series only. */
    ratingRange: z.tuple([z.number(), z.number()]).optional(),
    theme: z.string().nullable(),
    puzzles: z.array(woodpeckerPuzzleSchema),
    cycles: z.array(woodpeckerCycleSchema),
    completedAt: z.number().nullable(),
});
export type WoodpeckerSeries = z.infer<typeof woodpeckerSeriesSchema>;

export const woodpeckerStoreSchema = z.array(woodpeckerSeriesSchema);

export type SeriesPhase =
    | { kind: "active"; cycle: WoodpeckerCycle }
    | { kind: "frozen"; until: number; nextCycleIndex: number }
    | { kind: "completed" };
