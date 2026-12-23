import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { dynamic, GET } from './route.js';

describe('GET /api/resume/download', () => {
    it('is prerendered and returns the PDF as an attachment', async () => {
        expect(dynamic).toBe('force-static');
        const res = await GET();
        expect(res.status).toBe(200);
        expect(res.headers.get('content-type')).toBe('application/pdf');
        expect(res.headers.get('content-disposition')).toBe('attachment; filename="resume.pdf"');
        expect(Buffer.from(await res.arrayBuffer()).equals(readFileSync('public/assets/resume.pdf'))).toBe(true);
    });
});
