# puzzle-training

Chess puzzle training logic in TypeScript, with no UI and no chess engine:

- **Woodpecker method** (`src/woodpecker.ts`): six cycles over one puzzle set (28, 14, 7, 4, 2, 1 days), a 24-hour freeze between cycles, adaptive difficulty while the set is built in cycle 1, and per-cycle stats.
- **Puzzle rating** (`src/puzzleRating.ts`): Glicko-1 style rating with rating deviation that grows while a profile is idle. Each puzzle id counts once per profile.
- **Puzzle Rush** (`src/puzzleRush.ts`): 3-minute, 5-minute and survival modes, rising difficulty bands and personal records. Rush never changes the puzzle rating.
- **History** (`src/puzzleHistory.ts`): every attempt per profile, from any source.
- **Profile store** (`src/profileStore.ts`): one JSON file per profile, validated with zod, saved atomically. A corrupt file is moved aside, never overwritten.
- **Session** (`src/session.ts`): records a finished puzzle into history and rating in one step.

## Usage

```bash
npm install
npm test
npm run typecheck
```

Requires Node 20 or newer.

## License

Apache License 2.0. Copyright 2026 Werner Kruger. See `LICENSE` and `NOTICE`.
