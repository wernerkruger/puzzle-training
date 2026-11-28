import type { PuzzleHistoryEntry } from "../puzzleHistory";
import type { ProfileData } from "../profileStore";
import { applyRushRun, type RushMode } from "../puzzleRush";

export interface RushPuzzle {
    id: number;
    rating: number;
    fen: string;
    moves: string[];
}

/**
 * Records one puzzle played during a Puzzle Rush run. It goes into the history; Rush results
 * never change the puzzle rating.
 */
export function recordRushPuzzle(
    profile: ProfileData,
    puzzle: RushPuzzle,
    solved: boolean,
    timeMs: number | null,
    at: number,
): ProfileData {
    const entry: PuzzleHistoryEntry = {
        id: puzzle.id,
        rating: puzzle.rating,
        fen: puzzle.fen,
        moves: puzzle.moves,
        solved,
        timeMs,
        at,
        source: "rush",
    };
    return { ...profile, history: [...profile.history, entry] };
}

/** Records a finished run in the profile's Rush records. */
export function finishRushRun(
    profile: ProfileData,
    mode: RushMode,
    score: number,
    now: number,
): { profile: ProfileData; newBest: boolean } {
    const { records, newBest } = applyRushRun(profile.rush, mode, score, now);
    return { profile: { ...profile, rush: records }, newBest };
}
