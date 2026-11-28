import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { profileFileName } from "./fileName";
import { emptyProfile, profileDataSchema, type ProfileData } from "./schema";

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
        let json: unknown;
        let valid = true;
        try {
            json = JSON.parse(raw);
        } catch {
            valid = false;
        }
        const parsed = valid ? profileDataSchema.safeParse(json) : undefined;
        if (parsed?.success) return { data: parsed.data };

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
