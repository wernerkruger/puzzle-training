import { z } from "zod";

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

export const DAY_MS = 24 * 60 * 60 * 1000;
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
const MIN_RATING = 400;
const MAX_RATING = 3200;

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

export function cycleDurationMs(index: number): number {
    return (CYCLE_DAYS[index] ?? 1) * DAY_MS;
}

function newCycle(index: number, startAt: number): WoodpeckerCycle {
    return {
        index,
        startAt,
        deadline: startAt + cycleDurationMs(index),
        endedAt: null,
        endReason: null,
        attempts: {},
    };
}

function clampRating(r: number): number {
    return Math.min(MAX_RATING, Math.max(MIN_RATING, Math.round(r)));
}

/** Rating range to draw the next new puzzle from (cycle 1). `widen` adds extra margin on each side. */
export function nextPuzzleRatingRange(series: WoodpeckerSeries, widen = 0): [number, number] {
    const t = series.targetRating;
    const cap = series.maxNextRating ?? null;
    if (cap === null) {
        return [clampRating(t - RATING_WINDOW - widen), clampRating(t + RATING_WINDOW + widen)];
    }
    // After a miss: similar strength, never higher than the missed puzzle. Only widen downwards.
    const max = clampRating(Math.min(cap, t + RATING_WINDOW));
    const min = clampRating(Math.min(t, cap) - RATING_WINDOW - widen);
    return [Math.min(min, max), max];
}

export function createSeries(input: {
    id: string;
    user: string;
    name: string;
    db: string;
    startRating?: number;
    theme: string | null;
    now: number;
}): WoodpeckerSeries {
    return {
        id: input.id,
        user: input.user,
        name: input.name,
        createdAt: input.now,
        db: input.db,
        targetRating: clampRating(input.startRating ?? WOODPECKER_START_RATING),
        missStreak: 0,
        maxNextRating: null,
        theme: input.theme,
        puzzles: [],
        cycles: [newCycle(0, input.now)],
        completedAt: null,
    };
}

function currentCycle(series: WoodpeckerSeries): WoodpeckerCycle | undefined {
    return series.cycles[series.cycles.length - 1];
}

/** Drops puzzles fetched in cycle 1 but never attempted, so the frozen set is exactly what was played. */
function freezeSet(series: WoodpeckerSeries, cycle: WoodpeckerCycle): WoodpeckerSeries {
    const keep = series.puzzles
        .map((p, i) => ({ p, a: cycle.attempts[String(i)] }))
        .filter((x) => x.a !== undefined);
    const attempts: Record<string, WoodpeckerAttempt> = {};
    keep.forEach((x, i) => {
        attempts[String(i)] = x.a!;
    });
    return {
        ...series,
        puzzles: keep.map((x) => x.p),
        cycles: series.cycles.map((c) => (c === cycle ? { ...c, attempts } : c)),
    };
}

function endCycle(
    series: WoodpeckerSeries,
    endedAt: number,
    reason: NonNullable<WoodpeckerCycle["endReason"]>,
): WoodpeckerSeries {
    const cycle = currentCycle(series);
    if (!cycle || cycle.endedAt !== null) return series;
    const ended: WoodpeckerCycle = { ...cycle, endedAt, endReason: reason };
    let next: WoodpeckerSeries = {
        ...series,
        cycles: [...series.cycles.slice(0, -1), ended],
    };
    if (ended.index === 0) {
        next = freezeSet(next, ended);
    }
    const isLast = ended.index >= CYCLE_COUNT - 1;
    if (isLast || next.puzzles.length === 0) {
        next = { ...next, completedAt: endedAt };
    }
    return next;
}

/**
 * Applies every time‑based transition up to `now`: closes cycles whose time ran out and opens
 * the next cycle once its 24h freeze has passed. Returns the same object when nothing changed.
 */
export function advanceSeries(series: WoodpeckerSeries, now: number): WoodpeckerSeries {
    let s = series;
    for (let guard = 0; guard < CYCLE_COUNT * 2 + 2; guard++) {
        if (s.completedAt !== null) return s;
        const cycle = currentCycle(s);
        if (!cycle) return s;
        if (cycle.endedAt === null) {
            if (now < cycle.deadline) return s;
            s = endCycle(s, cycle.deadline, "deadline");
            continue;
        }
        const unfreezeAt = cycle.endedAt + FREEZE_MS;
        if (now < unfreezeAt) return s;
        s = { ...s, cycles: [...s.cycles, newCycle(cycle.index + 1, unfreezeAt)] };
    }
    return s;
}

export function seriesPhase(series: WoodpeckerSeries, now: number): SeriesPhase {
    const s = advanceSeries(series, now);
    if (s.completedAt !== null) return { kind: "completed" };
    const cycle = currentCycle(s)!;
    if (cycle.endedAt === null) return { kind: "active", cycle };
    return { kind: "frozen", until: cycle.endedAt + FREEZE_MS, nextCycleIndex: cycle.index + 1 };
}

/**
 * Records the first result for a puzzle in the active cycle (later results for the same puzzle
 * are ignored). Ends cycles 2–6 as soon as every puzzle has been attempted.
 */
export function recordAttempt(
    series: WoodpeckerSeries,
    puzzleIndex: number,
    result: WoodpeckerAttempt["result"],
    timeMs: number,
    now: number,
): WoodpeckerSeries {
    const s = advanceSeries(series, now);
    const cycle = currentCycle(s);
    if (!cycle || cycle.endedAt !== null || s.completedAt !== null) return s;
    if (puzzleIndex < 0 || puzzleIndex >= s.puzzles.length) return s;
    const key = String(puzzleIndex);
    if (cycle.attempts[key]) return s;
    const updated: WoodpeckerCycle = {
        ...cycle,
        attempts: { ...cycle.attempts, [key]: { result, timeMs, at: now } },
    };
    let next: WoodpeckerSeries = { ...s, cycles: [...s.cycles.slice(0, -1), updated] };
    if (updated.index === 0) {
        if (result === "correct") {
            // Solved first time: next new puzzle is a bit harder.
            next = {
                ...next,
                targetRating: clampRating(next.targetRating + RATING_STEP),
                missStreak: 0,
                maxNextRating: null,
            };
        } else {
            // Missed: next puzzle may not be rated higher than this one.
            const missedRating = s.puzzles[puzzleIndex]!.rating;
            const streak = (next.missStreak ?? 0) + 1;
            let target = next.targetRating;
            let missStreak = streak;
            if (streak >= MISS_STREAK_LIMIT) {
                // Several misses in a row: drop the level clearly below the last missed puzzle.
                target = clampRating(Math.min(target, missedRating) - MISS_STREAK_DROP);
                missStreak = 0;
            }
            next = { ...next, targetRating: target, missStreak, maxNextRating: missedRating };
        }
    }
    if (updated.index > 0 && Object.keys(updated.attempts).length >= next.puzzles.length) {
        next = endCycle(next, now, "completed");
    }
    return next;
}

/** User ends cycle 1 before the 4 weeks are up; the set is frozen at what they've done. */
export function finishFirstCycleEarly(series: WoodpeckerSeries, now: number): WoodpeckerSeries {
    const s = advanceSeries(series, now);
    const cycle = currentCycle(s);
    if (!cycle || cycle.index !== 0 || cycle.endedAt !== null) return s;
    return endCycle(s, now, "manual");
}

/** Appends a newly fetched puzzle during cycle 1. */
export function addPuzzleToSet(
    series: WoodpeckerSeries,
    puzzle: WoodpeckerPuzzle,
): WoodpeckerSeries {
    const cycle = currentCycle(series);
    if (!cycle || cycle.index !== 0 || cycle.endedAt !== null) return series;
    return { ...series, puzzles: [...series.puzzles, puzzle] };
}

/** First puzzle in the active cycle that hasn't been attempted yet (null if none). */
export function nextUnattemptedIndex(
    series: WoodpeckerSeries,
    cycle: WoodpeckerCycle,
): number | null {
    for (let i = 0; i < series.puzzles.length; i++) {
        if (!cycle.attempts[String(i)]) return i;
    }
    return null;
}

export interface CycleStats {
    index: number;
    days: number;
    attempted: number;
    total: number;
    correct: number;
    accuracy: number | null;
    avgTimeSec: number | null;
    totalTimeMs: number;
    status: "upcoming" | "active" | "frozen" | "done";
    startAt: number | null;
    deadline: number | null;
    endedAt: number | null;
    endReason: WoodpeckerCycle["endReason"];
}

export function cycleStats(series: WoodpeckerSeries, now: number): CycleStats[] {
    const s = advanceSeries(series, now);
    const out: CycleStats[] = [];
    for (let i = 0; i < CYCLE_COUNT; i++) {
        const c = s.cycles[i];
        const attempts = c ? Object.values(c.attempts) : [];
        const correct = attempts.filter((a) => a.result === "correct").length;
        const totalTimeMs = attempts.reduce((acc, a) => acc + a.timeMs, 0);
        let status: CycleStats["status"] = "upcoming";
        if (c) {
            if (c.endedAt === null) status = "active";
            else if (
                i === s.cycles.length - 1 &&
                s.completedAt === null &&
                now < c.endedAt + FREEZE_MS
            )
                status = "frozen";
            else status = "done";
        }
        out.push({
            index: i,
            days: CYCLE_DAYS[i],
            attempted: attempts.length,
            // During cycle 1 the set is still growing.
            total: i === 0 && c?.endedAt === null ? attempts.length : s.puzzles.length,
            correct,
            accuracy: attempts.length ? Math.round((correct / attempts.length) * 1000) / 10 : null,
            avgTimeSec: attempts.length
                ? Math.round(totalTimeMs / attempts.length / 100) / 10
                : null,
            totalTimeMs,
            status,
            startAt: c?.startAt ?? null,
            deadline: c?.deadline ?? null,
            endedAt: c?.endedAt ?? null,
            endReason: c?.endReason ?? null,
        });
    }
    return out;
}

export interface CompletedPuzzle {
    /** Index in `series.puzzles` (also the puzzle number shown to the user, minus one). */
    index: number;
    puzzle: WoodpeckerPuzzle;
    /** Result per cycle, aligned with `series.cycles` (null = not attempted in that cycle). */
    results: (WoodpeckerAttempt | null)[];
    /** Most recent attempt across all cycles. */
    last: WoodpeckerAttempt;
}

/** Every puzzle in the series that has been attempted at least once, in set order. */
export function completedPuzzles(series: WoodpeckerSeries): CompletedPuzzle[] {
    const out: CompletedPuzzle[] = [];
    series.puzzles.forEach((puzzle, index) => {
        const results = series.cycles.map((c) => c.attempts[String(index)] ?? null);
        let last: WoodpeckerAttempt | null = null;
        for (const r of results) if (r && (!last || r.at >= last.at)) last = r;
        if (last) out.push({ index, puzzle, results, last });
    });
    return out;
}

/** "3d 4h", "5h 12m", "42m" — for countdowns. */
export function formatDuration(ms: number): string {
    const totalMin = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(totalMin / (60 * 24));
    const h = Math.floor((totalMin % (60 * 24)) / 60);
    const m = totalMin % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}
