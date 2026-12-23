import { createHash } from 'node:crypto';
import sharp from 'sharp';

const PNG_SIGNATURE = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);

// The format the bytes really are, whatever the file is called.
export function detectFormat(buffer) {
    if (buffer.subarray(0, 8).equals(PNG_SIGNATURE)) return 'png';
    if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) return 'jpeg';
    if (buffer.toString('latin1', 0, 4) === 'RIFF' && buffer.toString('latin1', 8, 12) === 'WEBP') return 'webp';
    if (buffer.toString('latin1', 4, 8) === 'ftyp' && /^avi[fs]$/.test(buffer.toString('latin1', 8, 12))) return 'avif';
    return null;
}

export async function dimensions(buffer) {
    const { width, height } = await sharp(buffer).metadata();
    return { width, height };
}

export function totalBytes(files) {
    return files.reduce((sum, file) => sum + file.bytes, 0);
}

export function contentHash(buffer) {
    return createHash('sha256').update(buffer).digest('hex');
}

// Groups of two or more files with identical content. Takes [{ path, hash }].
export function duplicateGroups(files) {
    const byHash = new Map();
    for (const { path, hash } of files) {
        byHash.set(hash, [...(byHash.get(hash) ?? []), path]);
    }
    return [...byHash.values()].filter((paths) => paths.length > 1).map((paths) => paths.sort());
}
