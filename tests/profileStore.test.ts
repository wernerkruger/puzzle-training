import { mkdtemp, readdir, readFile, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { emptyProfile, profileFileName, ProfileStore } from "../src/profileStore";
import { recordPuzzleResult } from "../src/session";

let dir: string;
beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "pt-store-"));
});

const result = (id: number, solved: boolean, source: "puzzles" | "rush" = "puzzles") => ({
    puzzle: { id, rating: 1500, fen: "8/8/8/8/8/8/8/K6k w - - 0 1", moves: ["a1a2"] },
    solved,
    timeMs: 1000,
    source,
    at: 1_000_000 + id,
});

describe("profileFileName", () => {
    it("is case-insensitive and safe", () => {
        expect(profileFileName(" Werner ")).toBe("werner.json");
        expect(profileFileName("a/../b")).toBe("a_b.json");
        expect(() => profileFileName("  ")).toThrow();
    });
});

describe("ProfileStore", () => {
    it("returns an empty profile when none is saved", async () => {
        const { data, quarantinedTo } = await new ProfileStore(dir).load("Werner");
        expect(data).toEqual(emptyProfile("Werner"));
        expect(quarantinedTo).toBeUndefined();
    });

    it("round-trips a saved profile", async () => {
        const store = new ProfileStore(dir);
        const saved = recordPuzzleResult(emptyProfile("Werner"), result(1, true));
        await store.save(saved);
        expect((await store.load("werner")).data).toEqual(saved);
        expect((await readdir(dir)).filter((f) => f.includes(".tmp-"))).toEqual([]);
    });

    it("moves a corrupt file aside instead of wiping it", async () => {
        const store = new ProfileStore(dir, () => 42);
        await writeFile(join(dir, "werner.json"), "{not json", "utf8");
        const { data, quarantinedTo } = await store.load("Werner");
        expect(data.history).toEqual([]);
        expect(quarantinedTo).toBe(join(dir, "werner.json.corrupt-42"));
        expect(await readFile(quarantinedTo!, "utf8")).toBe("{not json");
    });

    it("update applies a change and saves it", async () => {
        const store = new ProfileStore(dir);
        await store.update("Werner", (p) => recordPuzzleResult(p, result(1, true)));
        await store.update("Werner", (p) => recordPuzzleResult(p, result(2, false)));
        const { data } = await store.load("Werner");
        expect(data.history.map((h) => h.id)).toEqual([1, 2]);
        expect(data.rating.count).toBe(2);
    });
});

describe("recordPuzzleResult", () => {
    it("rates normal puzzles but not Puzzle Rush", () => {
        const p = recordPuzzleResult(emptyProfile("W"), result(1, true, "rush"));
        expect(p.rating.count).toBe(0);
        expect(p.history).toHaveLength(1);
        const q = recordPuzzleResult(p, result(2, true));
        expect(q.rating.count).toBe(1);
        expect(q.rating.rating).toBeGreaterThan(1500);
    });

    it("does not rate a repeated puzzle twice", () => {
        const once = recordPuzzleResult(emptyProfile("W"), result(7, true));
        const twice = recordPuzzleResult(once, result(7, false));
        expect(twice.rating).toBe(once.rating);
        expect(twice.history).toHaveLength(2);
    });
});
