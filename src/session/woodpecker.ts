import type { PuzzleHistoryEntry } from "../puzzleHistory";
import { applyPuzzleRating } from "../puzzleRating";
import type { ProfileData } from "../profileStore";
import { tryRecordAttempt, type WoodpeckerSeries } from "../woodpecker";

/** Adds a new Woodpecker series to a profile (ids must be unique per profile). */
export function addWoodpeckerSeries(profile: ProfileData, series: WoodpeckerSeries): ProfileData {
    if (profile.woodpecker.some((s) => s.id === series.id)) {
        throw new Error(`Woodpecker series ${JSON.stringify(series.id)} already exists`);
    }
    return { ...profile, woodpecker: [...profile.woodpecker, series] };
}

/** Replaces a series in the profile (matched by id). Unknown ids leave the profile unchanged. */
export function updateWoodpeckerSeries(
    profile: ProfileData,
    seriesId: string,
    fn: (series: WoodpeckerSeries) => WoodpeckerSeries,
): ProfileData {
    const index = profile.woodpecker.findIndex((s) => s.id === seriesId);
    if (index < 0) return profile;
    const woodpecker = [...profile.woodpecker];
    woodpecker[index] = fn(woodpecker[index]!);
    return { ...profile, woodpecker };
}

/**
 * Records a Woodpecker attempt for a profile. The series applies its own rules first (see
 * `tryRecordAttempt`): time-based transitions up to `now`, then the attempt counts only if the
 * series has an active cycle, the index is in the set, and that puzzle has no result yet in this
 * cycle. Only an attempt that counted is added to the history and rated; an ignored attempt still
 * stores the advanced series.
 */
export function recordWoodpeckerAttempt(
    profile: ProfileData,
    seriesId: string,
    puzzleIndex: number,
    solved: boolean,
    timeMs: number,
    now: number,
): ProfileData {
    const series = profile.woodpecker.find((s) => s.id === seriesId);
    if (!series) return profile;
    const outcome = tryRecordAttempt(
        series,
        puzzleIndex,
        solved ? "correct" : "incorrect",
        timeMs,
        now,
    );
    const next = updateWoodpeckerSeries(profile, seriesId, () => outcome.series);
    const puzzle = outcome.recorded;
    if (!puzzle) return next;

    const entry: PuzzleHistoryEntry = {
        id: puzzle.id,
        rating: puzzle.rating,
        fen: puzzle.fen,
        moves: puzzle.moves,
        solved,
        timeMs,
        at: now,
        source: "woodpecker",
    };
    // Woodpecker repeats (cycles 2–6) never move the rating: each puzzle id is rated once.
    const rating = applyPuzzleRating(
        next.rating,
        puzzle,
        solved ? "correct" : "incorrect",
        now,
    );
    return { ...next, rating, history: [...next.history, entry] };
}
