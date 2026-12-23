import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { fileURLToPath } from 'node:url';
import { afterEach, describe, expect, it } from 'vitest';

const script = fileURLToPath(new URL('./feature-blog.js', import.meta.url));
let server;
afterEach(() => server?.close());

async function list(status, body) {
    server = createServer((request, response) => {
        const answer = typeof body === 'function' ? body(new URL(request.url, 'http://localhost').searchParams) : body;
        response.writeHead(status, { 'Content-Type': 'application/json' });
        response.end(JSON.stringify(answer));
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const child = spawn(process.execPath, [script, '--list'], {
        env: { ...process.env, BLOG_API_BASE_URL: `http://127.0.0.1:${server.address().port}` },
    });
    let output = '';
    for (const stream of [child.stdout, child.stderr]) stream.on('data', (chunk) => { output += chunk; });
    const [code] = await once(child, 'close');
    return { code, output };
}

const post = (slug, slot = null) => ({ slug, title: `Title ${slug}`, featured_slot: slot });

describe('feature-blog --list', () => {
    it('prints the featured posts in slot order and the newest post from the { data, meta } answer', async () => {
        const data = [post('new'), post('second', 'featured-secondary-1'), post('main', 'featured-main')];
        const { code, output } = await list(200, { data, meta: { page: 1, limit: 20, total: 3, pages: 1 } });
        expect(output).toContain('featured-main → Title main (/blogs/main)');
        expect(output.indexOf('featured-main')).toBeLessThan(output.indexOf('featured-secondary-1'));
        expect(output).toContain('Hero (latest post): Title new (/blogs/new)');
        expect(code).toBe(0);
    });

    it('reads every page, so an old featured post is listed too', async () => {
        const all = Array.from({ length: 130 }, (_, i) => post(`p${i}`, i === 129 ? 'featured-main' : null));
        // Pages as GET /api/blogs does: 20 posts unless asked for more, 100 at most.
        const { code, output } = await list(200, (query) => {
            const page = Number(query.get('page') || 1);
            const limit = Math.min(100, Number(query.get('limit') || 20));
            return {
                data: all.slice((page - 1) * limit, page * limit),
                meta: { page, limit, total: all.length, pages: Math.ceil(all.length / limit) },
            };
        });
        expect(output).toContain('featured-main → Title p129 (/blogs/p129)');
        expect(output).toContain('Hero (latest post): Title p0 (/blogs/p0)');
        expect(code).toBe(0);
    });

    it('fails with the error of the API', async () => {
        const { code, output } = await list(500, { error: 'Failed to fetch blogs' });
        expect(output).toContain('Failed to fetch blogs');
        expect(code).toBe(1);
    });
});
