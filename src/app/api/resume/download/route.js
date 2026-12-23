import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

// Read at build time only; next.config.js keeps the file out of the server output.
export const dynamic = 'force-static';

export async function GET() {
  const file = await readFile(join(process.cwd(), 'public', 'assets', 'resume.pdf'));
  return new Response(file, {
    headers: { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="resume.pdf"' },
  });
}
