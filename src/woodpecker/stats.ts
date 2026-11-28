import { advanceSeries } from "./cycles";
import {
    CYCLE_COUNT,
    CYCLE_DAYS,
    FREEZE_MS,
    type WoodpeckerAttempt,
    type WoodpeckerCycle,
    type WoodpeckerPuzzle,
    type WoodpeckerSeries,
} from "./schema";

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
