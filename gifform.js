// ============ gifform.js : تحويل صور الاستمارات إلى GIF (فيديو قصير متكرر كما يعرضه واتساب) ============
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';

const BUNDLED = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
const FFMPEGS = [...new Set([process.env.FFMPEG_PATH, fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null, 'ffmpeg', BUNDLED].filter(Boolean))];
const FRAMES = 45;           // 3 ثوانٍ بسرعة 15 إطاراً
const CACHE = new Map();     // بصمة الصورة -> الفيديو الناتج

const run = (bin, args) => new Promise((resolve, reject) => {
    execFile(bin, ['-y', '-v', 'error', ...args], { timeout: 60000 }, (err) => (err ? reject(err) : resolve()));
});

async function toBuffer(image) {
    if (Buffer.isBuffer(image)) return image;
    const src = image?.url || image;
    if (/^https?:/i.test(src)) {
        const res = await fetch(src, { signal: AbortSignal.timeout(20000) });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return Buffer.from(await res.arrayBuffer());
    }
    return fs.readFileSync(src);
}

async function convert(buf) {
    const sharp = (await import('sharp')).default;
    const { data, info } = await sharp(buf, { failOn: 'none' }).rotate().resize(720, 720, { fit: 'inside', withoutEnlargement: true })
        .flatten({ background: '#000000' }).png().toBuffer({ resolveWithObject: true });
    const w = info.width - (info.width % 2), h = info.height - (info.height % 2);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gif_'));
    const src = path.join(dir, 'in.png'), out = path.join(dir, 'out.mp4');
    try {
        fs.writeFileSync(src, data);
        // حركة تقريب خفيفة ذهاباً وإياباً حتى تظهر الصورة متحركة
        const vf = `scale=${w * 2}:${h * 2},zoompan=z='1+0.05*sin(PI*on/${FRAMES})':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${FRAMES}:s=${w}x${h}:fps=15`;
        let last;
        for (const bin of FFMPEGS) {
            try {
                await run(bin, ['-i', src, '-vf', vf, '-frames:v', String(FRAMES), '-an', '-c:v', 'libx264', '-preset', 'veryfast', '-pix_fmt', 'yuv420p', '-movflags', '+faststart', out]);
                return fs.readFileSync(out);
            } catch (e) { last = e; }
        }
        throw last;
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

// يرجع محتوى رسالة GIF، وإن تعذر التحويل يرجع الصورة كما هي حتى لا تتعطل الاستمارة
export async function gifMedia(image) {
    try {
        const buf = await toBuffer(image);
        const key = crypto.createHash('sha1').update(buf).digest('hex');
        let video = CACHE.get(key);
        if (!video) {
            video = await convert(buf);
            if (CACHE.size >= 30) CACHE.delete(CACHE.keys().next().value);
            CACHE.set(key, video);
        }
        return { video, gifPlayback: true, mimetype: 'video/mp4' };
    } catch (e) {
        console.error('تعذر تحويل الصورة إلى GIF:', e?.message || e);
        return { image: typeof image === 'string' ? { url: image } : image };
    }
}
