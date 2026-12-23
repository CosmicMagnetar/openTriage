// No cookies, credentials, model calls or writes. Run after each deployment.
import assert from 'node:assert/strict';

function origin(name) {
    const url = new URL(process.env[name]);
    assert(url.protocol === 'https:' && url.href === url.origin + '/', name + ' must be an HTTPS origin');
    return url.origin;
}

const web = origin('WEB_ORIGIN');
const api = origin('API_ORIGIN');

async function check(url, status = 200, method = 'GET') {
    const res = await fetch(url, {
        method,
        headers: { Origin: web },
        redirect: 'error',
        signal: AbortSignal.timeout(30000),
    });
    assert.equal(res.status, status, new URL(url).pathname + ' returned ' + res.status);
    console.log(status, new URL(url).pathname);
    return res;
}

const [home, health, dashboard] = await Promise.all([
    check(web), check(api + '/api/health'), check(web + '/dashboard/find'),
    check(api + '/api/auth/me', 401),
    // Signed out, so this can only ever be refused. It checks that deletion needs a sign-in.
    check(api + '/api/me', 401, 'DELETE'),
]);
const body = await health.json();
assert.equal(body.status, 'healthy');
assert.equal(body.database, 'connected');
if (web !== api) assert.equal(health.headers.get('access-control-allow-origin'), web);
const html = await home.text();
assert.match(html, /<title>OpenTriage/i);
const asset = html.match(/src="(\/assets\/index-[\w-]+\.js)"/)?.[1];
assert(asset && (await dashboard.text()).includes(asset), 'SPA route must serve the same release');
const bundle = await (await check(web + asset)).text();
assert(bundle.includes(api), 'Frontend was built for another API origin');
// Route names and copy that must (or must not) be in the release people actually load.
for (const text of ['/privacy', '/data-deletion', 'A tour with sample data']) assert(bundle.includes(text), 'Missing from the live site: ' + text);
for (const text of ['10K+', '50K+', '95% accuracy', 'Read-only access']) assert(!bundle.includes(text), 'Unproven claim is live: ' + text);
const { programs } = await (await check(api + '/api/programs')).json();
assert(Array.isArray(programs) && programs.length > 0, 'No opportunities returned');
const bounties = programs.filter((p) => p.kind === 'bounty');
assert(bounties.every((p) => p.lastMergedAt && p.repo !== 'UnsafeLabs/Bounty-Hunters'), 'A bounty from an unchecked repo is listed');
console.log(bounties.length + ' bounties listed (0 is normal until the first sync after a deploy)');
console.log('Deployment checks passed');
