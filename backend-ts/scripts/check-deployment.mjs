// No cookies, credentials, model calls or writes. Run after each deployment.
import assert from 'node:assert/strict';

function origin(name) {
    const url = new URL(process.env[name]);
    assert(url.protocol === 'https:' && url.href === url.origin + '/', name + ' must be an HTTPS origin');
    return url.origin;
}

const web = origin('WEB_ORIGIN');
const api = origin('API_ORIGIN');

async function check(url, status = 200) {
    const res = await fetch(url, {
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
console.log('Deployment checks passed');
