import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { z } from "zod";
import { puzzleHistoryEntrySchema } from "./puzzleHistory";
import { emptyPuzzleRating, puzzleRatingSchema } from "./puzzleRating";
import { rushRecordsSchema } from "./puzzleRush";
import { woodpeckerStoreSchema } from "./woodpecker";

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

/** File name for a profile. Names match case-insensitively, like the history store. */
export function profileFileName(name: string): string {
    const slug = name
        .trim()
        .toLowerCase()
        .replace(/[^a-z0-9_-]+/g, "_")
        .replace(/^_+|_+$/g, "");
    if (!slug) throw new Error(`invalid profile name: ${JSON.stringify(name)}`);
    return `${slug}.json`;
}

export interface LoadResult {
    data: ProfileData;
    /** Set when the file existed but couldn't be read; it was moved here instead of overwritten. */
    quarantinedTo?: string;
}

export class ProfileStore {
    constructor(
        readonly dir: string,
        private readonly clock: () => number = Date.now,
    ) {}

    pathFor(name: string): string {
        return join(this.dir, profileFileName(name));
    }

    /**
     * Loads a profile. A missing file gives an empty profile. A file that isn't valid JSON or
     * doesn't match the schema is moved aside (never deleted), and an empty profile is returned.
     */
    async load(name: string): Promise<LoadResult> {
        const path = this.pathFor(name);
        let raw: string;
        try {
            raw = await readFile(path, "utf8");
        } catch (e) {
            if ((e as NodeJS.ErrnoException).code === "ENOENT") return { data: emptyProfile(name) };
            throw e;
        }
        let parsed: z.SafeParseReturnType<unknown, ProfileData>;
        try {
            parsed = profileDataSchema.safeParse(JSON.parse(raw));
        } catch {
            parsed = { success: false } as z.SafeParseReturnType<unknown, ProfileData>;
        }
        if (parsed.success) return { data: parsed.data };

        const quarantinedTo = `${path}.corrupt-${this.clock()}`;
        await rename(path, quarantinedTo);
        return { data: emptyProfile(name), quarantinedTo };
    }

    /** Saves a profile atomically: write a temp file, then rename it over the old one. */
    async save(data: ProfileData): Promise<void> {
        const valid = profileDataSchema.parse(data);
        await mkdir(this.dir, { recursive: true });
        const path = this.pathFor(valid.name);
        const tmp = `${path}.tmp-${process.pid}-${this.clock()}`;
        await writeFile(tmp, JSON.stringify(valid), "utf8");
        await rename(tmp, path);
    }

    /** Load, apply `fn`, save. Returns the saved data. */
    async update(name: string, fn: (data: ProfileData) => ProfileData): Promise<ProfileData> {
        const { data } = await this.load(name);
        const next = fn(data);
        await this.save(next);
        return next;
    }
}
