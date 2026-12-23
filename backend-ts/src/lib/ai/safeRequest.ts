/**
 * HTTPS POST to an address a user may have typed (Settings → AI → Custom).
 * The server must not become a way into private networks, so:
 * - HTTPS only, no credentials, query or fragment in the address;
 * - every resolved address must be public, and the connection uses exactly the
 *   addresses that were checked (a second DNS answer can't swap them);
 * - redirects are never followed, and answers are capped in size and time.
 */
import { lookup as dnsLookup, type LookupAddress } from "node:dns";
import { request } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

/** Message is safe to show to the user. */
export class BlockedAddress extends Error {}

const MAX_ANSWER = 5 * 1024 * 1024;

const PRIVATE_V4 = new BlockList();
for (const [net, bits] of [
    ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8], ["169.254.0.0", 16], ["172.16.0.0", 12],
    ["192.0.0.0", 24], ["192.0.2.0", 24], ["192.88.99.0", 24], ["192.168.0.0", 16], ["198.18.0.0", 15],
    ["198.51.100.0", 24], ["203.0.113.0", 24], ["224.0.0.0", 4], ["240.0.0.0", 4],
] as const) PRIVATE_V4.addSubnet(net, bits, "ipv4");

// IPv6 is an allowlist: only global unicast, minus ranges that are reserved or can wrap an IPv4 address.
const GLOBAL_V6 = new BlockList();
GLOBAL_V6.addSubnet("2000::", 3, "ipv6");
const RESERVED_V6 = new BlockList();
for (const [net, bits] of [["2001::", 23], ["2001:db8::", 32], ["2002::", 16], ["3fff::", 20]] as const) RESERVED_V6.addSubnet(net, bits, "ipv6");

export function isPublicAddress(ip: string): boolean {
    const family = isIP(ip);
    if (family === 4) return !PRIVATE_V4.check(ip, "ipv4");
    if (family === 6) return GLOBAL_V6.check(ip, "ipv6") && !RESERVED_V6.check(ip, "ipv6");
    return false;
}

/** The address as stored: no trailing slash and no endpoint path. Throws BlockedAddress. */
export function cleanBaseUrl(input: string): string {
    let url: URL;
    try { url = new URL(input.trim()); } catch { throw new BlockedAddress("Enter a full address, such as https://example.com/v1"); }
    if (url.protocol !== "https:") throw new BlockedAddress("The address must start with https://");
    if (url.username || url.password || url.search || url.hash) throw new BlockedAddress("Remove any login, ? or # part from the address");
    if (url.href.length > 300) throw new BlockedAddress("That address is too long");
    const host = url.hostname.replace(/^\[|\]$/g, "");
    if (isIP(host) && !isPublicAddress(host)) throw new BlockedAddress("That address is on a private network, so OpenTriage can't reach it");
    return url.origin + url.pathname.replace(/\/+$/, "").replace(/\/(chat\/completions|messages)$/, "");
}

/** Used for the connection itself, so what was checked is what is dialled. */
export const publicLookup: LookupFunction = (hostname, options, callback) => {
    dnsLookup(hostname, { ...options, all: true }, (err, found) => {
        const addresses = found as LookupAddress[] | undefined;
        if (err || !addresses?.length) return callback(err ?? new Error("No address found"), "", 0);
        // One private answer is enough to refuse: the caller may try any of them.
        if (!addresses.every((a) => isPublicAddress(a.address))) {
            return callback(new BlockedAddress("That address is on a private network, so OpenTriage can't reach it"), "", 0);
        }
        if (options.all) return callback(null, addresses);
        callback(null, addresses[0].address, addresses[0].family);
    });
};

/** Early check when saving, so a wrong address fails there and not in the first report. */
export async function assertPublicHost(baseUrl: string): Promise<void> {
    const host = new URL(cleanBaseUrl(baseUrl)).hostname.replace(/^\[|\]$/g, "");
    if (isIP(host)) return; // cleanBaseUrl checked it
    await new Promise<void>((resolve, reject) => publicLookup(host, { all: true }, (err) => {
        if (!err) return resolve();
        reject(err instanceof BlockedAddress ? err : new BlockedAddress("Could not find that address. Check the spelling."));
    }));
}

export interface PostOptions { timeoutMs: number; /** Tests only. */ lookup?: LookupFunction; ca?: string }

export async function postJson(address: string, headers: Record<string, string>, body: unknown, options: PostOptions): Promise<{ status: number; text: string }> {
    const url = new URL(address);
    cleanBaseUrl(address); // Node skips lookup for a literal IP, so check it here
    const data = Buffer.from(JSON.stringify(body));
    return new Promise((resolve, reject) => {
        const req = request(url, {
            method: "POST",
            headers: { ...headers, "Content-Type": "application/json", Accept: "application/json", "Content-Length": data.length },
            lookup: options.lookup ?? publicLookup,
            ca: options.ca,
            agent: false,
            signal: AbortSignal.timeout(options.timeoutMs),
        }, (res) => {
            const status = res.statusCode ?? 0;
            if (status >= 300 && status < 400) {
                res.destroy();
                return reject(new BlockedAddress("The AI address redirects somewhere else. Enter the final address in Settings."));
            }
            const chunks: Buffer[] = [];
            let size = 0;
            res.on("data", (chunk: Buffer) => {
                size += chunk.length;
                if (size > MAX_ANSWER) return void res.destroy(new Error("Answer too large"));
                chunks.push(chunk);
            });
            res.on("end", () => resolve({ status, text: Buffer.concat(chunks).toString("utf8") }));
            res.on("error", reject);
        });
        req.on("error", reject);
        req.end(data);
    });
}
