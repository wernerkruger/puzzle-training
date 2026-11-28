import { currentRd } from "./glicko";
import { PUZZLE_RD_PROVISIONAL, type PuzzleRating } from "./schema";

export function isProvisional(r: PuzzleRating, now: number = Date.now()): boolean {
    return currentRd(r, now) > PUZZLE_RD_PROVISIONAL;
}

/** "1534" or "1534?" while still provisional. */
export function formatPuzzleRating(r: PuzzleRating, now: number = Date.now()): string {
    return `${Math.round(r.rating)}${isProvisional(r, now) ? "?" : ""}`;
}
