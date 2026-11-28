/** One day in milliseconds. All schedules use fixed 24-hour days, not calendar days. */
export const DAY_MS = 24 * 60 * 60 * 1000;

/** "3d 4h", "5h 12m", "42m" — for countdowns. */
export function formatDuration(ms: number): string {
    const totalMin = Math.max(0, Math.floor(ms / 60000));
    const d = Math.floor(totalMin / (60 * 24));
    const h = Math.floor((totalMin % (60 * 24)) / 60);
    const m = totalMin % 60;
    if (d > 0) return `${d}d ${h}h`;
    if (h > 0) return `${h}h ${m}m`;
    return `${m}m`;
}
