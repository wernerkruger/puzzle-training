import { advanceSeries, currentCycle, endCycle } from "./cycles";
import { clampRating } from "./difficulty";
import {
    MISS_STREAK_DROP,
    MISS_STREAK_LIMIT,
    RATING_STEP,
    type WoodpeckerAttempt,
    type WoodpeckerCycle,
    type WoodpeckerPuzzle,
    type WoodpeckerSeries,
} from "./schema";

export interface AttemptOutcome {
    /** The series after time-based transitions and, if it counted, the attempt. */
    series: WoodpeckerSeries;
    /**
     * The puzzle the attempt was for, when the attempt counted. Null when it was ignored: no
     * active cycle (frozen or completed), an index outside the set, or a puzzle that already has
     * a result in this cycle.
     */
    recorded: WoodpeckerPuzzle | null;
}

/**
 * Records the first result for a puzzle in the active cycle (later results for the same puzzle
 * are ignored). Time-based transitions up to `now` are applied first, so `puzzleIndex` refers to
 * the set as it is at `now` (after cycle 1 ends, the set is frozen and re-indexed). Ends cycles
 * 2–6 as soon as every puzzle has been attempted.
 */
export function tryRecordAttempt(
    series: WoodpeckerSeries,
    puzzleIndex: number,
    result: WoodpeckerAttempt["result"],
    timeMs: number,
    now: number,
): AttemptOutcome {
    const s = advanceSeries(series, now);
    const ignored = { series: s, recorded: null };
    const cycle = currentCycle(s);
    if (!cycle || cycle.endedAt !== null || s.completedAt !== null) return ignored;
    if (puzzleIndex < 0 || puzzleIndex >= s.puzzles.length) return ignored;
    const key = String(puzzleIndex);
    if (cycle.attempts[key]) return ignored;
    const puzzle = s.puzzles[puzzleIndex]!;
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
            const missedRating = puzzle.rating;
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
    return { series: next, recorded: puzzle };
}

/** Like `tryRecordAttempt`, returning only the series. */
export function recordAttempt(
    series: WoodpeckerSeries,
    puzzleIndex: number,
    result: WoodpeckerAttempt["result"],
    timeMs: number,
    now: number,
): WoodpeckerSeries {
    return tryRecordAttempt(series, puzzleIndex, result, timeMs, now).series;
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
