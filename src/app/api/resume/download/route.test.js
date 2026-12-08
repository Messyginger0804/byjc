import { beforeEach, describe, expect, it, vi } from 'vitest';

const m = vi.hoisted(() => ({ readFile: vi.fn() }));
vi.mock('fs/promises', () => ({ readFile: m.readFile, default: { readFile: m.readFile } }));
vi.mock('@/utils/metaData', () => ({ default: { resume: '/assets/resume.pdf' } }));

import { GET } from './route.js';

beforeEach(() => {
    vi.resetAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
});

describe('GET /api/resume/download', () => {
    it('serves the configured file as a PDF attachment', async () => {
        m.readFile.mockResolvedValue(Buffer.from('%PDF-1.4 test'));
        const res = await GET();
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('application/pdf');
        expect(res.headers.get('content-disposition')).toBe('attachment; filename="resume.pdf"');
        expect(await res.text()).toBe('%PDF-1.4 test');
        expect(m.readFile.mock.calls[0][0]).toMatch(/public[\\/]assets[\\/]resume\.pdf$/);
    });

    it('returns 404 when the file cannot be read', async () => {
        m.readFile.mockRejectedValue(new Error('ENOENT'));
        const res = await GET();
        expect(res.status).toBe(404);
        expect(await res.text()).toBe('Resume not found.');
    });
});
