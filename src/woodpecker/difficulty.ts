import {
    MAX_RATING,
    MIN_RATING,
    RATING_WINDOW,
    type WoodpeckerSeries,
} from "./schema";

/** Woodpecker ratings are whole numbers within [MIN_RATING, MAX_RATING]. */
export function clampRating(r: number): number {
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
