import sharp from 'sharp';

const WINDOW = 8;
const STEP = 4;
const C1 = (0.01 * 255) ** 2;
const C2 = (0.03 * 255) ** 2;

// Mean structural similarity of two single-channel 8-bit planes of one size, over 8x8 windows.
export function ssim(a, b, width, height) {
    if (a.length !== width * height || b.length !== width * height) {
        throw new Error('ssim: planes must both be width x height');
    }
    const windowWidth = Math.min(WINDOW, width);
    const windowHeight = Math.min(WINDOW, height);
    const n = windowWidth * windowHeight;
    let total = 0;
    let windows = 0;
    for (let y = 0; y + windowHeight <= height; y += STEP) {
        for (let x = 0; x + windowWidth <= width; x += STEP) {
            let sumA = 0;
            let sumB = 0;
            let sumAA = 0;
            let sumBB = 0;
            let sumAB = 0;
            for (let j = y; j < y + windowHeight; j += 1) {
                for (let i = j * width + x, end = i + windowWidth; i < end; i += 1) {
                    sumA += a[i];
                    sumB += b[i];
                    sumAA += a[i] * a[i];
                    sumBB += b[i] * b[i];
                    sumAB += a[i] * b[i];
                }
            }
            const meanA = sumA / n;
            const meanB = sumB / n;
            const varA = sumAA / n - meanA * meanA;
            const varB = sumBB / n - meanB * meanB;
            const covariance = sumAB / n - meanA * meanB;
            total += ((2 * meanA * meanB + C1) * (2 * covariance + C2))
                / ((meanA * meanA + meanB * meanB + C1) * (varA + varB + C2));
            windows += 1;
        }
    }
    return total / windows;
}

// `input` as it would be seen at the given size on a flat background, as brightness (BT.601)
// plus its three colour channels.
async function planes(input, width, height, background) {
    const data = await sharp(input)
        .resize(width, height, { fit: 'fill' })
        .flatten({ background })
        .toColourspace('srgb')
        .raw()
        .toBuffer();
    const out = [0, 1, 2, 3].map(() => new Float32Array(width * height));
    for (let i = 0; i < width * height; i += 1) {
        const [r, g, b] = [data[i * 3], data[i * 3 + 1], data[i * 3 + 2]];
        out[0][i] = 0.299 * r + 0.587 * g + 0.114 * b;
        out[1][i] = r;
        out[2][i] = g;
        out[3][i] = b;
    }
    return out;
}

async function alphaPlane(input, width, height) {
    return sharp(input).ensureAlpha().resize(width, height, { fit: 'fill' }).extractChannel(3).raw().toBuffer();
}

// Structural similarity at the display width. `score` is the usual brightness-only SSIM;
// `worstChannel` is the lowest of red, green, blue and alpha, reported for review. Images with
// alpha are also judged on black and on white so damage to transparent edges counts on either theme.
export async function imageSimilarity(before, after, { width } = {}) {
    const meta = await sharp(before).metadata();
    const targetWidth = Math.min(width ?? meta.width, meta.width);
    const targetHeight = Math.round((meta.height * targetWidth) / meta.width);
    const backgrounds = meta.hasAlpha ? ['#000000', '#ffffff'] : ['#000000'];
    const result = { score: 1, worstChannel: 1 };
    for (const background of backgrounds) {
        const [a, b] = await Promise.all([
            planes(before, targetWidth, targetHeight, background),
            planes(after, targetWidth, targetHeight, background),
        ]);
        result.score = Math.min(result.score, ssim(a[0], b[0], targetWidth, targetHeight));
        for (let channel = 1; channel < 4; channel += 1) {
            result.worstChannel = Math.min(result.worstChannel, ssim(a[channel], b[channel], targetWidth, targetHeight));
        }
    }
    if (meta.hasAlpha) {
        const [a, b] = await Promise.all([before, after].map((input) => alphaPlane(input, targetWidth, targetHeight)));
        result.worstChannel = Math.min(result.worstChannel, ssim(a, b, targetWidth, targetHeight));
    }
    return result;
}
