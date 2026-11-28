import type { PuzzleHistoryEntry, PuzzleSource } from "../puzzleHistory";
import { applyPuzzleRating } from "../puzzleRating";
import type { ProfileData } from "../profileStore";

export interface PuzzleResult {
    puzzle: { id: number; rating: number; rd?: number | null; fen: string; moves: string[] };
    solved: boolean;
    timeMs: number | null;
    source: PuzzleSource;
    at: number;
}

/**
 * Records one finished puzzle for a profile: always adds it to the history, and updates the
 * puzzle rating unless it came from Puzzle Rush (Rush never changes the rating). Repeats of an
 * already-rated puzzle leave the rating alone (see `applyPuzzleRating`). Woodpecker attempts and
 * Puzzle Rush runs have their own entry points (`./woodpecker`, `./rush`).
 */
export function recordPuzzleResult(profile: ProfileData, result: PuzzleResult): ProfileData {
    const entry: PuzzleHistoryEntry = {
        id: result.puzzle.id,
        rating: result.puzzle.rating,
        fen: result.puzzle.fen,
        moves: result.puzzle.moves,
        solved: result.solved,
        timeMs: result.timeMs,
        at: result.at,
        source: result.source,
    };
    const rating =
        result.source === "rush"
            ? profile.rating
            : applyPuzzleRating(
                  profile.rating,
                  result.puzzle,
                  result.solved ? "correct" : "incorrect",
                  result.at,
              );
    return { ...profile, rating, history: [...profile.history, entry] };
}
