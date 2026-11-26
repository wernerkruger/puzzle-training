import { z } from "zod";

/**
 * Puzzle Rush, like Chess.com: solve as many puzzles as possible. Puzzles start easy and get
 * harder with every puzzle. A wrong move is a strike and moves straight on to the next puzzle;
 * three strikes end the run. The timed modes also end when the clock runs out. Rush results
 * don't change the puzzle rating.
 */

export const RUSH_MODES = ["3min", "5min", "survival"] as const;
export type RushMode = (typeof RUSH_MODES)[number];

export const RUSH_MAX_STRIKES = 3;
const RUSH_START_RATING = 600;
const RUSH_MAX_RATING = 3000;
const RUSH_BAND = 100;

export const RUSH_CONFIG: Record<
    RushMode,
    { label: string; timeMs: number | null; ratingStep: number }
> = {
    "3min": { label: "3 Minute", timeMs: 3 * 60 * 1000, ratingStep: 45 },
    "5min": { label: "5 Minute", timeMs: 5 * 60 * 1000, ratingStep: 35 },
    survival: { label: "Survival", timeMs: null, ratingStep: 30 },
};

/** Rating band for the `n`-th puzzle (0-based) of a run. Bands are 100 wide so the DB cache is reused. */
export function rushRatingRange(mode: RushMode, n: number, widen = 0): [number, number] {
    const target = Math.min(RUSH_MAX_RATING, RUSH_START_RATING + n * RUSH_CONFIG[mode].ratingStep);
    const min = Math.floor(target / RUSH_BAND) * RUSH_BAND;
    return [Math.max(0, min - widen), min + RUSH_BAND + widen];
}

export const rushModeRecordSchema = z.object({
    best: z.number(),
    bestAt: z.number().optional(),
    runs: z.number(),
    totalSolved: z.number(),
});
export type RushModeRecord = z.infer<typeof rushModeRecordSchema>;

export const rushRecordsSchema = z.object({
    "3min": rushModeRecordSchema.optional(),
    "5min": rushModeRecordSchema.optional(),
    survival: rushModeRecordSchema.optional(),
});
export type RushRecords = z.infer<typeof rushRecordsSchema>;

/** Records a finished run. A score of 0 still counts as a run but never as a best. */
export function applyRushRun(
    records: RushRecords,
    mode: RushMode,
    score: number,
    now: number,
): { records: RushRecords; newBest: boolean } {
    const prev = records[mode];
    const newBest = score > 0 && score > (prev?.best ?? 0);
    const next: RushModeRecord = {
        best: newBest ? score : (prev?.best ?? 0),
        bestAt: newBest ? now : prev?.bestAt,
        runs: (prev?.runs ?? 0) + 1,
        totalSolved: (prev?.totalSolved ?? 0) + score,
    };
    return { records: { ...records, [mode]: next }, newBest };
}
