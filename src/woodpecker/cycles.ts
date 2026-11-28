import { DAY_MS } from "../time";
import { clampRating } from "./difficulty";
import {
    CYCLE_COUNT,
    CYCLE_DAYS,
    FREEZE_MS,
    WOODPECKER_START_RATING,
    type SeriesPhase,
    type WoodpeckerAttempt,
    type WoodpeckerCycle,
    type WoodpeckerSeries,
} from "./schema";

export function cycleDurationMs(index: number): number {
    return (CYCLE_DAYS[index] ?? 1) * DAY_MS;
}

export function newCycle(index: number, startAt: number): WoodpeckerCycle {
    return {
        index,
        startAt,
        deadline: startAt + cycleDurationMs(index),
        endedAt: null,
        endReason: null,
        attempts: {},
    };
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

export function currentCycle(series: WoodpeckerSeries): WoodpeckerCycle | undefined {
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

export function endCycle(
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

/** User ends cycle 1 before the 4 weeks are up; the set is frozen at what they've done. */
export function finishFirstCycleEarly(series: WoodpeckerSeries, now: number): WoodpeckerSeries {
    const s = advanceSeries(series, now);
    const cycle = currentCycle(s);
    if (!cycle || cycle.index !== 0 || cycle.endedAt !== null) return s;
    return endCycle(s, now, "manual");
}
