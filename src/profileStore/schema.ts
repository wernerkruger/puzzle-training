import { z } from "zod";
import { puzzleHistoryEntrySchema } from "../puzzleHistory";
import { emptyPuzzleRating, puzzleRatingSchema } from "../puzzleRating";
import { rushRecordsSchema } from "../puzzleRush";
import { woodpeckerStoreSchema } from "../woodpecker";

/**
 * Everything one local profile has trained: puzzle rating, Woodpecker series, Puzzle Rush
 * records and the attempt history. Each profile is one JSON file in the store directory.
 */
export const PROFILE_VERSION = 1;

export const profileDataSchema = z.object({
    version: z.literal(PROFILE_VERSION),
    name: z.string(),
    rating: puzzleRatingSchema,
    woodpecker: woodpeckerStoreSchema,
    rush: rushRecordsSchema,
    /** Oldest attempt first. */
    history: z.array(puzzleHistoryEntrySchema),
});
export type ProfileData = z.infer<typeof profileDataSchema>;

export function emptyProfile(name: string): ProfileData {
    return {
        version: PROFILE_VERSION,
        name,
        rating: emptyPuzzleRating(),
        woodpecker: [],
        rush: {},
        history: [],
    };
}
