/**
 * Reports take longer than a proxy keeps a request open. A run continues on
 * the server, and the page asks again until it is done. One run per person.
 */
type Job = { user: string; promise: Promise<unknown>; settled: boolean };
const jobs = new Map<string, Job>();
const KEEP_MS = 5 * 60_000;

export type Waited<T> = { state: "done"; value: T } | { state: "working" } | { state: "busy" } | { state: "none" };

/** Start `run` (or join the run with this key) and wait up to `waitMs`. With no `run`, only joins. */
export async function runJob<T>(user: string, key: string, run: (() => Promise<T>) | null, waitMs = 20_000): Promise<Waited<T>> {
    let job = jobs.get(key);
    if (!job) {
        if (!run) return { state: "none" };
        if ([...jobs.values()].some((j) => j.user === user && !j.settled)) return { state: "busy" };
        const created: Job = { user, promise: run(), settled: false };
        job = created;
        jobs.set(key, created);
        // Kept for a while after it ends, so a page that asks late still gets the answer or the error.
        const forget = () => {
            created.settled = true;
            setTimeout(() => { if (jobs.get(key) === created) jobs.delete(key); }, KEEP_MS).unref?.();
        };
        created.promise.then(forget, forget);
    }
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<null>((done) => { timer = setTimeout(() => done(null), waitMs); });
    try {
        const first = await Promise.race([job.promise.then((value) => ({ value: value as T })), late]);
        if (!first) return { state: "working" };
        if (jobs.get(key) === job) jobs.delete(key);
        return { state: "done", value: first.value };
    } catch (error) {
        if (jobs.get(key) === job) jobs.delete(key);
        throw error;
    } finally {
        clearTimeout(timer);
    }
}
