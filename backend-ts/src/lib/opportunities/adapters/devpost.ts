import type { Program } from "../../programs";
import { parseHumanDate } from "../dates";

export const DEVPOST_URL = "https://devpost.com/api/hackathons?search=open%20source&status%5B%5D=open&per_page=50";

// Devpost elides the first year and sometimes the second month.
function period(value: string) {
    const m = /^([A-Za-z]{3}) (\d{1,2})(?:, (\d{4}))? - (?:([A-Za-z]{3}) )?(\d{1,2}), (\d{4})$/.exec(value);
    if (!m) return null;
    const start = parseHumanDate(`${m[1]} ${m[2]}, ${m[3] || m[6]}`);
    const end = parseHumanDate(`${m[4] || m[1]} ${m[5]}, ${m[6]}`);
    if (!start || !end || start > end || +start.slice(-2) !== +m[2] || +end.slice(-2) !== +m[5]) return null;
    return { start, end };
}

export function devpostFromApi(data: unknown, today: string): Program[] {
    const rows = (data as { hackathons?: unknown })?.hackathons;
    if (!Array.isArray(rows)) throw new Error("Missing Devpost results");
    const programs: Program[] = [];
    for (const row of rows) {
        if (!Number.isSafeInteger(row?.id) || row.invite_only !== false || row.open_state !== "open"
            || typeof row.title !== "string" || typeof row.url !== "string"
            || !/^https:\/\/[a-z0-9-]+\.devpost\.com\/?$/i.test(row.url)) continue;
        const tags: string[] = [];
        if (Array.isArray(row.themes)) {
            for (const theme of row.themes) if (typeof theme?.name === "string") tags.push(theme.name);
        }
        if (![row.title, ...tags].some(s => /\bopen[ -]?source\b/i.test(s))) continue;
        const dates = period(row.submission_period_dates);
        if (!dates || dates.end < today) continue;
        if (row.displayed_location?.location === "Online") tags.push("Online");
        const prize = /^([$€£])<span data-currency-value>([1-9][\d,]*)<\/span>$/.exec(row.prize_amount);
        programs.push({
            id: `devpost-${row.id}`, kind: "hackathon", name: row.title,
            org: typeof row.organization_name === "string" ? row.organization_name : "Devpost",
            url: row.url, source: row.url, verification: "discovered", checkedAt: today,
            summary: ["Devpost contest", ...tags].join(" · "), tags,
            eligibility: "Check age, region, team size, licensing and AI rules on the organizer’s page.",
            reward: prize ? prize[1] + prize[2] : null, stipend: null, rolling: false, recurring: false,
            phases: [{ name: "Submission window", kind: "event", ...dates }],
        });
    }
    return programs;
}
