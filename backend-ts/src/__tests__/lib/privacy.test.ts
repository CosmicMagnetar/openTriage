/** One person's data must never reach another signed-in person. */
import { readFileSync, readdirSync } from "fs";
import { join, relative } from "path";
import type { Octokit } from "@octokit/rest";
import { fetchThread } from "@/lib/github/personal";
import { invalidateRepo } from "@/lib/github/services";
import { isPublicRoute } from "@/lib/routeConfig";

jest.mock("@/lib/sharedCache", () => ({
    sharedGet: jest.fn(async () => null), sharedSet: jest.fn(), sharedDropPrefix: jest.fn(),
}));
jest.mock("@/lib/history", () => ({}));

/** Signed-in routes that return the same public data to everyone. Add one only if that is true. */
const SAME_FOR_EVERYONE = ["/api/projects"];

const API = join(__dirname, "../../app/api");
const routes = (readdirSync(API, { recursive: true }) as string[]).filter((f) => /(^|[\\/])route\.ts$/.test(f)).map((f) => join(API, f));

test("every private route checks who is asking", () => {
    expect(routes.length).toBeGreaterThan(30);
    const open = routes
        .map((file) => ({ path: `/api/${relative(API, file).replace(/\\/g, "/").replace(/\/route\.ts$/, "")}`, code: readFileSync(file, "utf8") }))
        .filter(({ path, code }) => !isPublicRoute(path) && !SAME_FOR_EVERYONE.includes(path)
            && !/await (requireAuth|withGitHub|getCurrentUser)\(request\)/.test(code))
        .map(({ path }) => path);
    expect(open).toEqual([]);
});

describe("a conversation loaded by someone with access", () => {
    const item = { id: 1, user: { login: "owner" }, body: "private plan", created_at: "2026-12-01", html_url: "u", author_association: "OWNER" };
    const reader = (canRead: boolean) => {
        const get = jest.fn(async () => {
            if (!canRead) throw Object.assign(new Error("Not Found"), { status: 404 });
            return { data: item };
        });
        return { get, client: { issues: { get, listComments: async () => ({ data: [] }) } } as unknown as Octokit };
    };

    test("is not served to someone without access", async () => {
        const member = reader(true);
        const outsider = reader(false);
        expect((await fetchThread(member.client, "team", "secret", 1)).opening.body).toBe("private plan");
        await expect(fetchThread(outsider.client, "team", "secret", 1)).rejects.toMatchObject({ status: 404 });
        // The member still gets the saved copy.
        await fetchThread(member.client, "team", "secret", 1);
        expect(member.get).toHaveBeenCalledTimes(1);
    });

    test("is still cleared when the repo changes", async () => {
        const member = reader(true);
        await fetchThread(member.client, "team", "other", 1);
        invalidateRepo("team", "other");
        await fetchThread(member.client, "team", "other", 1);
        expect(member.get).toHaveBeenCalledTimes(2);
    });
});
