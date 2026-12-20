import { cached, invalidateRepo, peekCached } from "@/lib/github/services";
import { sharedGet } from "@/lib/sharedCache";

jest.mock("@/lib/sharedCache", () => ({
    sharedGet: jest.fn(async () => null), sharedSet: jest.fn(), sharedDropPrefix: jest.fn(),
}));
jest.mock("@/lib/history", () => ({}));

test("100 simultaneous cold callers share a database read and upstream fetch", async () => {
    const fetcher = jest.fn(async () => "answer");
    const values = await Promise.all(Array.from({ length: 100 }, () => cached("cold", 5000, fetcher)));
    expect(values).toEqual(Array(100).fill("answer"));
    expect(sharedGet).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
});
test("an older database read cannot overwrite a manual refresh", async () => {
    let release!: (v: unknown) => void;
    (sharedGet as jest.Mock).mockReturnValueOnce(new Promise(resolve => { release = resolve; }));
    const slow = cached("race", 5000, async () => "unexpected");
    await cached("race", 5000, async () => "new", true);
    release({ value: "old", freshUntil: Date.now()+5000, staleUntil: Date.now()+6000 });
    expect(await slow).toBe("new");
});
test("a late fetch cannot refill an invalidated issue", async () => {
    let release!: (v: string) => void;
    const key = "issue:team/repo#1:viewer";
    const slow = cached(key, 5000, () => new Promise<string>(resolve => { release = resolve; }), true);
    invalidateRepo("team", "repo");
    release("old");
    await slow;
    expect(peekCached(key)).toBeUndefined();
});
test("a shared tier failure falls through and upstream failures can retry", async () => {
    (sharedGet as jest.Mock).mockRejectedValueOnce(new Error("offline"));
    await expect(cached("retry", 5000, async () => { throw Error("upstream"); })).rejects.toThrow("upstream");
    expect(await cached("retry", 5000, async () => 42)).toBe(42);
});

test("unregistered repository clients get distinct, stable cache scopes", async () => {
    const { readerScope } = await import("@/lib/github/octokit");
    const first = {} as Parameters<typeof readerScope>[0];
    const second = {} as typeof first;
    expect(readerScope(first)).toBe(readerScope(first));
    expect(readerScope(first)).not.toBe(readerScope(second));
});
