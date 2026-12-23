/**
 * Reports take longer than a proxy keeps a request open. A run continues on
 * the server, and the page asks again until it is done. One run per person.
 */
/** What a run is doing now, so the page can say so. */
export type Stage = "finding" | "choosing" | "reading" | "writing";
type Job = { user: string; promise: Promise<unknown>; settled: boolean; stage: Stage | null; waiting: Set<() => void> };
const jobs = new Map<string, Job>();
const KEEP_MS = 5 * 60_000;

export type Waited<T> = { state: "done"; value: T } | { state: "working"; stage: Stage | null } | { state: "busy" } | { state: "none" };

/**
 * Start `run` (or join the run with this key) and wait up to `waitMs`. With no `run`, only joins.
 * `seen` is the stage the page already shows: a different one is returned at once. Leave it out to wait for the result only.
 */
export async function runJob<T>(user: string, key: string, run: ((progress: (stage: Stage) => void) => Promise<T>) | null, waitMs = 20_000, seen?: string): Promise<Waited<T>> {
    let job = jobs.get(key);
    if (!job) {
        if (!run) return { state: "none" };
        if ([...jobs.values()].some((j) => j.user === user && !j.settled)) return { state: "busy" };
        const created: Job = { user, promise: Promise.resolve(), settled: false, stage: null, waiting: new Set() };
        created.promise = run((stage) => {
            created.stage = stage;
            for (const wake of created.waiting) wake();
        });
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
    const { waiting } = job;
    let wake = () => { /* set below */ };
    const news = new Promise<null>((done) => {
        timer = setTimeout(() => done(null), waitMs);
        if (seen === undefined) return;
        wake = () => done(null);
        waiting.add(wake);
        if (!job.settled && job.stage && job.stage !== seen) wake();
    });
    try {
        const first = await Promise.race([job.promise.then((value) => ({ value: value as T })), news]);
        if (!first) return { state: "working", stage: job.stage };
        if (jobs.get(key) === job) jobs.delete(key);
        return { state: "done", value: first.value };
    } catch (error) {
        if (jobs.get(key) === job) jobs.delete(key);
        throw error;
    } finally {
        clearTimeout(timer);
        waiting.delete(wake);
    }
}
