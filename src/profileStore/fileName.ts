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
