import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import { getRedirectUrl, unstable_doesMiddlewareMatch, unstable_getResponseFromNextConfig } from 'next/experimental/testing/server';
import { adapter } from 'next/dist/server/web/adapter';
import { SignJWT } from 'jose';
import nextConfig from '../next.config.js';
import { proxy, config, EXTERNAL_REDIRECTS, INTERNAL_REWRITES, STORED_ROUTES } from './proxy.js';

const SECRET = 'test-secret-test-secret-test-secret-1234';
const originalSecret = process.env.ADMIN_JWT_SECRET;

const req = (url, { host, cookie, method = 'GET', headers: extra } = {}) => {
    const headers = { ...extra };
    if (host) headers.host = host;
    if (cookie) headers.cookie = cookie;
    return new NextRequest(url, { method, headers });
};

const sign = (secret = SECRET, exp = '1h') =>
    new SignJWT({ role: 'admin' }).setProtectedHeader({ alg: 'HS256' }).setExpirationTime(exp).sign(new TextEncoder().encode(secret));

const isNext = (res) => res.headers.get('x-middleware-next') === '1';
const rewriteTarget = (res) => res.headers.get('x-middleware-rewrite');

beforeAll(() => { process.env.ADMIN_JWT_SECRET = SECRET; });
afterEach(() => { process.env.ADMIN_JWT_SECRET = SECRET; });
afterAll(() => {
    if (originalSecret === undefined) delete process.env.ADMIN_JWT_SECRET;
    else process.env.ADMIN_JWT_SECRET = originalSecret;
});

describe('proxy admin auth', () => {
    it('lets the login page through without a cookie', async () => {
        const res = await proxy(req('https://byjc.dev/admin/login'));
        expect(isNext(res)).toBe(true);
    });

    it('redirects to login when there is no session cookie', async () => {
        const res = await proxy(req('https://byjc.dev/admin/dashboard'));
        expect(res.status).toBe(307);
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });

    it('redirects the bare /admin path and nested paths to login', async () => {
        for (const path of ['/admin', '/admin/blogs/new', '/administrator']) {
            const res = await proxy(req(`https://byjc.dev${path}`));
            expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
        }
    });

    it('redirects when the token is invalid', async () => {
        const res = await proxy(req('https://byjc.dev/admin', { cookie: 'admin_session=not-a-jwt' }));
        expect(res.status).toBe(307);
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });

    it('redirects when the token is signed with a different secret', async () => {
        const token = await sign('another-secret-another-secret-12345');
        const res = await proxy(req('https://byjc.dev/admin', { cookie: `admin_session=${token}` }));
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });

    it('redirects when the token is expired', async () => {
        const token = await sign(SECRET, '-1h');
        const res = await proxy(req('https://byjc.dev/admin', { cookie: `admin_session=${token}` }));
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });

    it('redirects when the cookie is empty', async () => {
        const res = await proxy(req('https://byjc.dev/admin', { cookie: 'admin_session=' }));
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });

    it('redirects (fails closed) when ADMIN_JWT_SECRET is not configured', async () => {
        const token = await sign();
        delete process.env.ADMIN_JWT_SECRET;
        const res = await proxy(req('https://byjc.dev/admin', { cookie: `admin_session=${token}` }));
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });

    it('passes through with a valid token', async () => {
        const token = await sign();
        const res = await proxy(req('https://byjc.dev/admin/blogs', { cookie: `admin_session=${token}` }));
        expect(isNext(res)).toBe(true);
        expect(res.headers.get('location')).toBeNull();
    });

    it('enforces admin auth for /admin paths regardless of subdomain host', async () => {
        const res = await proxy(req('https://byjc.dev/admin', { host: 'github.byjc.dev' }));
        expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
    });
});

describe('proxy non-admin routing', () => {
    it('passes plain requests through', async () => {
        for (const [url, host] of [['https://byjc.dev/blogs', 'byjc.dev'], ['https://byjc.dev/', undefined], ['https://www.byjc.dev/about', 'www.byjc.dev']]) {
            expect(isNext(await proxy(req(url, { host })))).toBe(true);
        }
    });

    it('passes assets through even on special subdomains', async () => {
        for (const path of ['/_next/static/a.js', '/api/jokes', '/favicon.ico', '/icons/a', '/images/a', '/logo.png']) {
            const res = await proxy(req(`https://x.byjc.dev${path}`, { host: 'github.byjc.dev' }));
            expect(isNext(res)).toBe(true);
        }
    });

    it('redirects resume subdomain root to /resume with 302 preserving the query', async () => {
        const res = await proxy(req('https://resume.byjc.dev/?a=1', { host: 'resume.byjc.dev' }));
        expect(res.status).toBe(302);
        expect(res.headers.get('location')).toBe('https://www.byjc.dev/resume?a=1');
    });

    it('redirects resume subdomain subpaths with 308', async () => {
        const res = await proxy(req('https://resume.byjc.dev/foo?b=2', { host: 'resume.byjc.dev' }));
        expect(res.status).toBe(308);
        expect(res.headers.get('location')).toBe('https://www.byjc.dev/foo?b=2');
    });

    it('redirects external subdomains with 308', async () => {
        const cases = { github: 'https://github.com/Messyginger0804', linkedin: 'https://www.linkedin.com/in/dev-jc/' };
        for (const [sub, dest] of Object.entries(cases)) {
            const res = await proxy(req(`https://${sub}.byjc.dev/`, { host: `${sub}.byjc.dev` }));
            expect(res.status).toBe(308);
            expect(res.headers.get('location')).toBe(dest);
        }
        const discord = await proxy(req('https://discord.byjc.dev/', { host: 'discord.byjc.dev' }));
        expect(discord.headers.get('location')).toContain('discordapp.com');
    });

    it('rewrites internal subdomain roots and redirects their subpaths', async () => {
        const root = await proxy(req('https://about.byjc.dev/', { host: 'about.byjc.dev' }));
        expect(rewriteTarget(root)).toContain('/about');
        const software = await proxy(req('https://software.byjc.dev/', { host: 'software.byjc.dev' }));
        expect(new URL(rewriteTarget(software)).pathname).toBe('/');
        const typo = await proxy(req('https://portfili.byjc.dev/', { host: 'portfili.byjc.dev' }));
        expect(new URL(rewriteTarget(typo)).pathname).toBe('/portfolio');

        const sub = await proxy(req('https://blogs.byjc.dev/post?x=1', { host: 'blogs.byjc.dev' }));
        expect(sub.status).toBe(308);
        expect(sub.headers.get('location')).toBe('https://www.byjc.dev/post?x=1');
    });

    it('ignores unknown subdomains and two-part hosts', async () => {
        expect(isNext(await proxy(req('https://foo.byjc.dev/', { host: 'foo.byjc.dev' })))).toBe(true);
        expect(isNext(await proxy(req('https://localhost:3000/', { host: 'localhost:3000' })))).toBe(true);
    });
});

describe('proxy admin token pinning', () => {
    const cookieFor = async (claims, alg = 'HS256', exp = '1h') => {
        const token = await new SignJWT(claims).setProtectedHeader({ alg }).setExpirationTime(exp).sign(new TextEncoder().encode(SECRET));
        return `admin_session=${token}`;
    };
    const run = async (cookie) => proxy(req('https://byjc.dev/admin/blogs', { cookie }));

    it('accepts a normal admin token', async () => {
        expect(isNext(await run(await cookieFor({ role: 'admin' })))).toBe(true);
    });

    it('rejects HS512, a missing role, role user and an expired token', async () => {
        const bad = [
            await cookieFor({ role: 'admin' }, 'HS512'),
            await cookieFor({}),
            await cookieFor({ role: 'user' }),
            await cookieFor({ role: 'admin' }, 'HS256', '-1h'),
        ];
        for (const cookie of bad) {
            const res = await run(cookie);
            expect(isNext(res)).toBe(false);
            expect(res.headers.get('location')).toBe('https://byjc.dev/admin/login');
        }
    });
});

describe('proxy redirects never change host', () => {
    const cases = [
        ['//3232235777', 'resume'],
        ['//localhost', 'resume'],
        ['//example.org/x', 'resume'],
        ['/\\evil', 'resume'],
        ['/%2Fevil', 'resume'],
        ['//', 'resume'],
        ['//example.org/x?a=1&b=2', 'resume'],
        ['//3232235777', 'blogs'],
        ['//example.org/x?a=1', 'about'],
        ['///example', 'contact'],
    ];

    it.each(cases)('keeps %s on www.byjc.dev for the %s subdomain', async (path, sub) => {
        const host = `${sub}.byjc.dev`;
        const res = await proxy(req(`https://${host}${path}`, { host }));
        const location = res.headers.get('location');
        const target = new URL(location);
        expect(target.host).toBe('www.byjc.dev');
        expect(target.protocol).toBe('https:');
        if (path.includes('?')) expect(target.search).toBe(path.slice(path.indexOf('?')));
    });

    it('collapses leading slashes into one and keeps the rest of the path', async () => {
        const res = await proxy(req('https://resume.byjc.dev//example.org/x?a=1', { host: 'resume.byjc.dev' }));
        expect(res.headers.get('location')).toBe('https://www.byjc.dev/example.org/x?a=1');
    });
});

// What the proxy ran on before public pages were left out: every path without a dot, on every host.
const EVERY_PAGE = { matcher: ['/((?!_next/|api/|.*\\..*).*)', '/'] };
const runsOn = (host, path, on = config) => unstable_doesMiddlewareMatch({ config: on, nextConfig, url: path, headers: { host } });

const PATHS = ['/', '/index', '/blogs', '/blogs/a-post', '/categories/all', '/resume', '/foo/admin', '/admin', '/admin/',
    '/admin/login', '/admin/jokes', '/admin/jokes/', '/admin/a/b/c', '/administrator', '/ADMIN/jokes', '/%61dmin/jokes', '//admin/jokes',
    '/index.rsc', '/blogs.rsc', '/a.png', '/api/jokes', '/_next/static/a.js'];
const SUBDOMAINS = [...new Set([...Object.keys(EXTERNAL_REDIRECTS), ...Object.keys(INTERNAL_REWRITES), 'resume'])];
const HOSTS = ['www.byjc.dev', 'byjc.dev', 'localhost:3000', 'foo.byjc.dev', 'byjc-git-x.vercel.app', 'GITHUB.byjc.dev', 'github.localhost:3000',
    'github.byjc.dev:3000', 'github.a.byjc.dev', 'blogs.foo.vercel.app', ...SUBDOMAINS.map((sub) => `${sub}.byjc.dev`)];

describe('proxy matcher', () => {
    it.each(['www.byjc.dev', 'byjc.dev', 'localhost:3000', 'byjc-git-x.vercel.app', 'foo.byjc.dev'])('does not run on public pages of %s', (host) => {
        for (const path of ['/', '/index', '/index.rsc', '/blogs', '/blogs/a-post', '/categories/all', '/about', '/nope', '/foo/admin']) {
            expect(runsOn(host, path), path).toBe(false);
        }
    });

    it.each(['www.byjc.dev', 'github.byjc.dev', 'resume.byjc.dev', 'byjc-git-x.vercel.app', 'localhost:3000'])('runs on every /admin path of %s', (host) => {
        for (const path of ['/admin', '/admin/', '/admin/login', '/admin/jokes', '/admin/jokes/', '/admin/comments', '/admin/a/b/c', '/administrator',
            '/admin.rsc', '/admin/jokes.rsc', '/admin/jokes.segments/_tree.segment.rsc', '/admin/x.pdf']) {
            expect(runsOn(host, path), path).toBe(true);
        }
    });

    it('runs on every subdomain the proxy handles, and names no other', () => {
        for (const sub of SUBDOMAINS) {
            for (const host of [`${sub}.byjc.dev`, `${sub}.byjc.dev:3000`, `${sub}.a.byjc.dev`]) {
                for (const path of ['/', '/index', '/index.rsc', '/blogs', '/a/b']) expect(runsOn(host, path), `${host}${path}`).toBe(true);
            }
        }
        for (const { has } of config.matcher.filter((entry) => typeof entry !== 'string')) {
            expect(has).toHaveLength(1);
            expect(has[0].value.match(/^\(([a-z|]+)\)/)[1].split('|').sort()).toEqual([...SUBDOMAINS].sort());
        }
    });

    it('skips files, API routes and build assets everywhere', () => {
        for (const host of HOSTS) {
            for (const path of ['/_next/static/a.js', '/_next/image', '/api/jokes', '/api/admin/login', '/a.png', '/assets/resume.pdf', '/blogs.rsc']) {
                expect(runsOn(host, path), `${host}${path}`).toBe(false);
            }
        }
    });

    it('leaves out no request that the proxy answers with more than a pass-through', async () => {
        let acted = 0;
        for (const host of HOSTS) {
            for (const path of PATHS) {
                if (!runsOn(host, path, EVERY_PAGE)) continue;
                const res = await proxy(req(`https://${host}${path}`, { host }));
                if (isNext(res)) continue;
                acted += 1;
                expect(runsOn(host, path), `${host}${path}`).toBe(true);
            }
        }
        expect(acted).toBeGreaterThan(100);
    });
});

describe('next.config.js routing', () => {
    const answer = (url) => unstable_getResponseFromNextConfig({ url, nextConfig, headers: { host: new URL(url, 'https://www.byjc.dev').host } });

    it.each([
        ['https://resume.byjc.dev/', 'https://www.byjc.dev/resume'],
        ['https://resume.byjc.dev/?a=1', 'https://www.byjc.dev/resume?a=1'],
        ['https://resume.byjc.dev/foo', 'https://www.byjc.dev/resume/foo'],
        ['https://resume.byjc.dev/foo/bar', 'https://www.byjc.dev/resume/foo/bar'],
    ])('sends %s straight to the canonical host', async (url, target) => {
        const res = await answer(url);
        expect(res.status).toBe(307);
        expect(getRedirectUrl(res)).toBe(target);
    });

    it('redirects no other host', async () => {
        for (const url of ['/', '/resume', 'https://about.byjc.dev/', 'https://byjc.dev/']) expect((await answer(url)).status).toBe(200);
    });

    it('keeps the resume PDF out of search results and serves it as an attachment on the download path', async () => {
        const file = await answer('/assets/resume.pdf');
        expect(file.headers.get('x-robots-tag')).toBe('noindex, nofollow');
        expect(file.headers.get('cache-control')).toBe('public, max-age=3600');
        expect(file.headers.get('content-disposition')).toBeNull();

        const download = await answer('/api/resume/download');
        expect(download.headers.get('x-robots-tag')).toBe('noindex, nofollow');
        expect(download.headers.get('cache-control')).toBe('public, max-age=3600');
        expect(download.headers.get('content-type')).toBe('application/pdf');
        expect(download.headers.get('content-disposition')).toBe('attachment; filename="resume.pdf"');
        expect((await answer('/resume')).headers.get('x-robots-tag')).toBe('noindex, nofollow');
    });

    it('lets browsers keep the public images for a day, never forever', async () => {
        for (const path of ['/blog-images/a.png', '/about-images/a.png', '/assets/home/a.webp', '/assets/mes/a.png', '/assets/brands/a.svg', '/assets/recommendations/a.jpg']) {
            expect((await answer(path)).headers.get('cache-control'), path).toBe('public, max-age=86400, stale-while-revalidate=604800');
        }
        for (const path of ['/', '/blogs', '/assets/logo.png', '/assets/other/a.png', '/api/jokes']) {
            expect((await answer(path)).headers.get('cache-control'), path).toBeNull();
        }
    });

    it('keeps the security headers on every kind of answer', async () => {
        for (const path of ['/', '/blogs', '/admin/login', '/api/jokes', '/assets/resume.pdf', '/api/resume/download', '/blog-images/a.png']) {
            const { headers } = await answer(path);
            expect(headers.get('content-security-policy'), path).toContain("default-src 'self'");
            expect(headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin');
            expect(headers.get('x-content-type-options')).toBe('nosniff');
            expect(headers.get('x-frame-options')).toBe('DENY');
        }
    });
});

const STORED_PATHS = ['/feed.xml', '/sitemap.xml', '/api/jokes/deck/1'];
const OTHER_PATHS = ['/feed.xml/x', '/feed.xml/index', '/sitemap.xml/x', '/sitemap.xml/index', '/sitemap.xml/a/b',
    '/api/jokes/deck/2', '/api/jokes/deck/index', '/api/jokes/deck/1/x', '/api/jokes/deck/%31'];
const GUARD_HOSTS = ['www.byjc.dev', 'byjc.dev', 'github.byjc.dev', 'resume.byjc.dev', 'blogs.byjc.dev', 'localhost:3000'];
const ask = (host, path, method, headers) => proxy(req(`https://${host}${path}`, { host, method, headers }));

describe('proxy guard of stored route handlers', () => {
    it.each(GUARD_HOSTS)('passes GET and HEAD of the stored paths through unchanged on %s', async (host) => {
        for (const path of STORED_PATHS) {
            for (const method of ['GET', 'HEAD']) {
                const res = await ask(host, `${path}?a=1`, method);
                expect(isNext(res), `${method} ${path}`).toBe(true);
                expect([...res.headers.keys()]).toEqual(['x-middleware-next']);
            }
        }
    });

    // The answers are those Next itself gives for a route that exports only GET and is not stored.
    it.each(GUARD_HOSTS)('answers every other method itself on %s', async (host) => {
        const answers = { OPTIONS: [204, 'GET, HEAD, OPTIONS'], POST: [405, null], PUT: [405, null], PATCH: [405, null], DELETE: [405, null], PROPFIND: [400, null] };
        for (const path of STORED_PATHS) {
            for (const [method, [status, allow]] of Object.entries(answers)) {
                const res = await ask(host, path, method, { 'x-http-method-override': 'GET', rsc: '1' });
                expect(isNext(res), `${method} ${path}`).toBe(false);
                expect(res.status, `${method} ${path}`).toBe(status);
                expect(res.headers.get('allow')).toBe(allow);
                expect(await res.text()).toBe('');
            }
        }
    });

    it.each(GUARD_HOSTS)('answers 404 for any other path under them on %s', async (host) => {
        for (const path of OTHER_PATHS) {
            for (const method of ['GET', 'HEAD', 'POST', 'OPTIONS']) {
                const res = await ask(host, path, method);
                expect(isNext(res), `${method} ${path}`).toBe(false);
                expect(res.status, `${method} ${path}`).toBe(404);
                expect(res.headers.get('cache-control'), `${method} ${path}`).toBe('no-store');
                if (path.startsWith('/api/')) expect(await res.json()).toEqual({ error: 'Not found' });
                else expect(await res.text()).toBe('Not found');
            }
        }
    });

    it('leaves their neighbours alone', async () => {
        for (const path of ['/feed.xmlx', '/sitemap.xml.gz', '/api/jokes/deck', '/api/jokes/deckx', '/api/jokes/random']) {
            expect(isNext(await ask('www.byjc.dev', path, 'POST')), path).toBe(true);
        }
    });

    it.each(['www.byjc.dev', 'byjc.dev', 'github.byjc.dev', 'a-preview.vercel.app', 'localhost:3000'])('runs on the stored paths and what is under them on %s', (host) => {
        for (const path of [...STORED_PATHS, ...OTHER_PATHS, '/feed.xml.rsc', '/sitemap.xml.rsc']) expect(runsOn(host, path), path).toBe(true);
    });

    it('does not run on their neighbours', () => {
        for (const path of ['/feed', '/feed.xmlx', '/feedaxml', '/FEED.XML', '/sitemap.xml.gz', '/api/jokes', '/api/jokes/random', '/api/jokes/deck', '/api/jokes/deckx', '/blogs']) {
            expect(runsOn('www.byjc.dev', path), path).toBe(false);
        }
    });
});

// A route handler that Next stores on demand has to be behind the guard. One that is prerendered by `next build` is not
// at risk: Next itself answers 405 for such a path before the handler runs.
const SAFE_STORED_ROUTES = {
    '/api/resume/download': 'no dynamic segment: prerendered by the build, so Next answers other methods itself',
};
const HANDLER_FILE = /^(route|sitemap|robots|manifest|icon|apple-icon|opengraph-image|twitter-image)\.(js|jsx|ts|tsx)$/;
// Any mention of generateStaticParams or a star re-export counts: the function need not be declared in the handler file.
const STORED = /\bgenerateStaticParams\b|export\s*\*|export\s+const\s+dynamic\s*=\s*['"](force-static|error)['"]|export\s+const\s+revalidate\s*=(?!\s*0\s*;)/;

// The URL of each stored handler up to its first dynamic segment, and whether it has one.
function storedHandlers(appDir) {
    return readdirSync(appDir, { recursive: true })
        .filter((file) => HANDLER_FILE.test(path.basename(file)) && STORED.test(readFileSync(path.join(appDir, file), 'utf8')))
        .map((file) => {
            const parts = file.split(path.sep);
            const name = parts.pop().replace(/\.\w+$/, '');
            if (name !== 'route') parts.push(name);
            const dynamic = parts.findIndex((part) => part.startsWith('['));
            const fixed = dynamic === -1 ? parts : parts.slice(0, dynamic);
            return { url: `/${fixed.filter((part) => !part.startsWith('(')).join('/')}`, dynamic: dynamic !== -1 };
        });
}
const unguarded = (appDir) => storedHandlers(appDir)
    .filter(({ url, dynamic }) => !STORED_ROUTES.some((route) => route.root === url) && (dynamic || !Object.hasOwn(SAFE_STORED_ROUTES, url)))
    .map(({ url }) => url);

describe('stored route handlers', () => {
    it('are all behind the guard, or safe for a stated reason', () => {
        const appDir = fileURLToPath(new URL('./app', import.meta.url));
        expect(storedHandlers(appDir)).toContainEqual({ url: '/api/resume/download', dynamic: false });
        expect(unguarded(appDir)).toEqual([]);
    });

    it('are found by every way of declaring one, and dynamic ones are not', () => {
        const appDir = mkdtempSync(path.join(tmpdir(), 'byjc-stored-'));
        const add = (file, source) => {
            mkdirSync(path.dirname(path.join(appDir, file)), { recursive: true });
            writeFileSync(path.join(appDir, file), source);
        };
        try {
            add('a/[[...index]]/route.js', 'export function generateStaticParams() { return []; }');
            add('b/[id]/route.js', 'export async function generateStaticParams() { return []; }');
            add('(group)/c/route.ts', "export const dynamic = 'force-static';");
            add('d/route.js', 'export const revalidate = 60;');
            add('e/sitemap.js', 'export const revalidate = false;');
            add('f/route.js', "export const dynamic = 'force-dynamic';");
            add('g/route.js', 'export const revalidate = 0;');
            add('h/page.js', 'export const revalidate = 60;');
            add('feed.xml/[[...index]]/route.js', 'export const revalidate = 86400;');
            add('api/jokes/deck/[version]/route.js', 'export const revalidate = 86400;');
            // Under a safe prefix but dynamic, so the reason it is safe does not hold.
            add('api/resume/download/[id]/route.js', 'export function generateStaticParams() { return []; }');
            add('i/[id]/route.js', 'const generateStaticParams = () => [];\nexport { generateStaticParams };');
            add('j/[id]/route.js', "export { GET, generateStaticParams } from '@/lib/j';");
            add('k/[id]/route.js', "export * from '@/lib/k';");
            expect(unguarded(appDir).sort()).toEqual(['/a', '/api/resume/download', '/b', '/c', '/d', '/e/sitemap', '/i', '/j', '/k']);
        } finally {
            rmSync(appDir, { recursive: true, force: true });
        }
    });

    it('each have a matcher entry', () => {
        for (const { path: stored, root } of STORED_ROUTES) {
            expect(runsOn('www.byjc.dev', stored), stored).toBe(true);
            expect(runsOn('www.byjc.dev', `${root}/x`), root).toBe(true);
        }
    });
});

// Sends a request the way the server does: the router's path goes through Next's own adapter to proxy().
async function deliver(sent, method = 'GET', headers = {}) {
    let pathname;
    const { response } = await adapter({
        page: 'middleware',
        handler: (request) => { pathname = request.nextUrl.pathname; return proxy(request); },
        request: { url: `http://localhost:3000${sent}`, method, headers: { host: 'www.byjc.dev', ...headers }, nextConfig: {}, page: {} },
    });
    return { pathname, response };
}

// /blogs is an optional catch-all, so without the guard every deeper path reaches the page and is stored as its own 404.
describe('proxy guard below a post', () => {
    afterEach(() => { vi.unstubAllEnvs(); });
    const DEEP = ['/blogs/a/b', '/blogs/x/y/z', '/blogs/a/b.png', '/blogs/index/x', '/blogs/a.b/c', '/blogs/a-post.segments/_tree.segment'];
    // The names Next.js gives the segments of a post (the first three are what the standalone server stores).
    const TRANSPORT = [
        '_head', '_tree', 'todo-remove-fake-segment/__PAGE__', '_full', '_index', 'blogs', 'blogs/$d$slug', 'blogs/$d$slug/__PAGE__',
    ].flatMap((name) => [`/blogs/a-post.segments/${name}.segment`, `/blogs/a-post.segments/${name}.segment.rsc`]);

    it.each(['www.byjc.dev', 'byjc.dev', 'foo.byjc.dev', 'localhost:3000', 'a-preview.vercel.app', 'constructor.byjc.dev'])('answers 404 and stores nothing on %s', async (host) => {
        for (const path of DEEP) {
            for (const method of ['GET', 'HEAD', 'POST']) {
                expect(runsOn(host, path), `${host}${path}`).toBe(true);
                const res = await ask(host, path, method);
                expect(isNext(res), `${method} ${path}`).toBe(false);
                expect(res.status).toBe(404);
                expect(res.headers.get('cache-control')).toBe('no-store');
            }
        }
    });

    it('leaves the list and the posts alone', async () => {
        for (const path of ['/blogs', '/blogs/a-post', '/blogs/index', '/blogs/a%2Fb', '/blogs/a-post?x=1']) {
            expect(runsOn('www.byjc.dev', path), path).toBe(false);
            expect(isNext(await ask('www.byjc.dev', path, 'GET')), path).toBe(true);
        }
        expect(isNext(await ask('www.byjc.dev', '/blogs/a-post.png', 'GET'))).toBe(true);
    });

    it('keeps the redirects of the handled subdomains, and answers 404 to the file names they pass through', async () => {
        for (const sub of ['github', 'blogs', 'resume', 'about']) {
            const redirected = await ask(`${sub}.byjc.dev`, '/blogs/a/b', 'GET');
            expect(redirected.status, sub).toBe(308);
            expect((await ask(`${sub}.byjc.dev`, '/blogs/a/b.png', 'GET')).status, sub).toBe(404);
        }
    });

    // The router and the matcher see the path as sent (`sent`), the proxy sees what Next's adapter makes of it: a final
    // `.rsc` is cut off, and a `..` that this leaves behind is resolved. Both only touch the last segment.
    it.each([
        ['/blogs/a/b', '/blogs/a/b'],
        ['/blogs/a/b.rsc', '/blogs/a/b'],
        ['/blogs/a/.rsc', '/blogs/a/'],
        ['/blogs/a/.rsc?x=1', '/blogs/a/'],
        ['/blogs/a.segments/.rsc', '/blogs/a.segments/'],
        ['/blogs/a/..rsc', '/blogs/a/'],
        ['/blogs/a/%2e.rsc', '/blogs/a/'],
        ['/blogs/a/...rsc', '/blogs/'],
        ['/blogs/a/%2e%2E.rsc', '/blogs/'],
        ['/blogs/a/b/...rsc', '/blogs/a/'],
        ['/blogs/a/b/.rsc', '/blogs/a/b/'],
        ['/blogs/a/.rsc.rsc', '/blogs/a/.rsc'],
        ['/blogs/a%2Fb/c', '/blogs/a%2Fb/c'],
        ['/blogs/%E0%A4%A/.rsc', '/blogs/%E0%A4%A/'],
        ['/_next/data/build/blogs/a/b.json', '/blogs/a/b'],
    ])('answers 404 to %s, which reaches it as %s', async (sent, received) => {
        for (const method of ['GET', 'HEAD', 'POST']) {
            for (const headers of [{}, { rsc: '1', 'next-router-prefetch': '1' }]) {
                const { pathname, response } = await deliver(sent, method, headers);
                expect(pathname).toBe(received);
                expect(response.status).toBe(404);
                expect(response.headers.get('cache-control')).toBe('no-store');
            }
        }
        expect(runsOn('www.byjc.dev', sent)).toBe(true);
    });

    it('lets the list and every one-level path through, in whatever form it arrives', async () => {
        for (const sent of ['/blogs', '/blogs.rsc', '/blogs?x=.rsc', '/blogs/a-post', '/blogs/a-post.rsc', '/blogs/a-post?x=/a/b', '/blogs/a%2Fb', '/blogs/index.rsc']) {
            const { response } = await deliver(sent, 'GET', { rsc: '1' });
            expect(isNext(response), sent).toBe(true);
        }
    });

    // The names are Next.js's own and may change, so any name passes: a 404 would break the click on a post. A path sent
    // without `.rsc` is no prefetch for Next's router, but it reaches the proxy as the same path as the prefetch does.
    it('lets any segment name of a post through on Vercel, at any depth and also without .rsc', async () => {
        vi.stubEnv('VERCEL', '1');
        for (const tail of ['r1.segment', 'r1/r2.segment', 'b/c.segment.rsc', 'blogs/%24d%24slug.segment.rsc', 'a/b/c/d.segment.rsc']) {
            expect(isNext((await deliver(`/blogs/a-post.segments/${tail}`)).response), tail).toBe(true);
        }
    });

    // What does not end in `.segment` or `.segment.rsc` cannot be a prefetch: a deeper path like any other.
    it.each(['x', '_tree', 'a/b/c', 'x/.rsc', 'x.rsc', '.rsc', '.segment.rsc', '_tree.segment/x', 'x.segment/.rsc', 'x.segment/..rsc', 'x.segment/a/...rsc', 'x.segments', 'xsegment'])(
        'answers 404 to .segments/%s, which is no segment prefetch, also on Vercel', async (tail) => {
            for (const vercel of ['1', '']) {
                vi.stubEnv('VERCEL', vercel);
                const { response } = await deliver(`/blogs/a-post.segments/${tail}`);
                expect(response.status).toBe(404);
                expect(response.headers.get('cache-control')).toBe('no-store');
            }
        });

    it('lets a post segment prefetch through on Vercel only', async () => {
        for (const path of TRANSPORT) {
            vi.stubEnv('VERCEL', '1');
            expect(isNext(await ask('www.byjc.dev', path, 'GET')), path).toBe(true);
            expect((await ask('www.byjc.dev', '/blogs/a/b', 'GET')).status).toBe(404);
            expect((await deliver('/blogs/a/.rsc')).response.status).toBe(404);
            expect((await deliver('/blogs/a/...rsc')).response.status).toBe(404);
            vi.stubEnv('VERCEL', '');
            expect((await ask('www.byjc.dev', path, 'GET')).status, path).toBe(404);
        }
    });
});
