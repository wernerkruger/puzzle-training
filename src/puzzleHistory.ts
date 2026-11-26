import { z } from "zod";

/** Where a puzzle was played. */
export const PUZZLE_SOURCES = ["puzzles", "woodpecker", "rush"] as const;
export type PuzzleSource = (typeof PUZZLE_SOURCES)[number];

/** One attempt at a puzzle by a local profile. */
export const puzzleHistoryEntrySchema = z.object({
    id: z.number(),
    rating: z.number(),
    /** Position before the opponent's setup move. */
    fen: z.string(),
    /** Full solution in UCI, setup move first. */
    moves: z.array(z.string()),
    solved: z.boolean(),
    /** Time spent on the attempt; null when time wasn't tracked. */
    timeMs: z.number().nullable(),
    /** When the attempt finished (epoch ms). */
    at: z.number(),
    source: z.enum(PUZZLE_SOURCES),
});

export type PuzzleHistoryEntry = z.infer<typeof puzzleHistoryEntrySchema>;

/** History per profile name, oldest attempt first. */
export const puzzleHistoryStoreSchema = z.record(z.string(), z.array(puzzleHistoryEntrySchema));

export type PuzzleHistoryStore = z.infer<typeof puzzleHistoryStoreSchema>;

/** Adds an attempt to `user`'s history (matching an existing key case-insensitively). */
export function appendPuzzleHistory(
    store: PuzzleHistoryStore,
    user: string,
    entry: PuzzleHistoryEntry,
): PuzzleHistoryStore {
    const lower = user.trim().toLowerCase();
    const key = Object.keys(store).find((k) => k.trim().toLowerCase() === lower) ?? user;
    return { ...store, [key]: [...(store[key] ?? []), entry] };
}
