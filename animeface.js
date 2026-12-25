// كشف وجه شخصية الأنمي بمصنِّف lbpcascade_animeface (رخصة MIT) لقصّ العيون بدقة
import fs from 'fs';

const CASCADE_URL = 'https://raw.githubusercontent.com/nagadomi/lbpcascade_animeface/master/lbpcascade_animeface.xml';
const CASCADE_FILE = new URL('./lbpcascade_animeface.xml', import.meta.url);
let cascade = null;

export function parseCascade(xml) {
    const nums = (s) => s.trim().split(/\s+/).map(Number);
    const win = Number(/<width>\s*(\d+)/.exec(xml)[1]);
    const [stagesXml, featuresXml] = xml.slice(xml.indexOf('<stages>')).split('<features>');
    const stages = stagesXml.split('<maxWeakCount>').slice(1).map((s) => ({
        threshold: Number(/<stageThreshold>([^<]+)/.exec(s)[1]),
        weak: [...s.matchAll(/<internalNodes>([^<]+)<\/internalNodes>\s*<leafValues>([^<]+)</g)].map((m) => {
            const n = nums(m[1]);
            return { f: n[2], subset: n.slice(3), leaf: nums(m[2]) };
        })
    }));
    const features = [...featuresXml.matchAll(/<rect>([^<]+)</g)].map((m) => nums(m[1]));
    if (!win || !stages.length || !features.length) throw new Error('bad cascade');
    return { win, stages, features };
}

export async function loadCascade() {
    if (cascade) return cascade;
    let xml;
    if (fs.existsSync(CASCADE_FILE)) xml = fs.readFileSync(CASCADE_FILE, 'utf8');
    else {
        const axios = (await import('axios')).default;
        xml = String((await axios.get(CASCADE_URL, { responseType: 'text', timeout: 30000 })).data);
        parseCascade(xml);   // لا نحفظ ملفاً تالفاً
        try { fs.writeFileSync(CASCADE_FILE, xml); } catch (e) { /* مجلد للقراءة فقط: نكتفي بالذاكرة */ }
    }
    cascade = parseCascade(xml);
    return cascade;
}

function resize(src, W, H, w, h) {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
        const fy = Math.max(0, (y + 0.5) * H / h - 0.5), y0 = Math.floor(fy), y1 = Math.min(H - 1, y0 + 1), dy = fy - y0;
        for (let x = 0; x < w; x++) {
            const fx = Math.max(0, (x + 0.5) * W / w - 0.5), x0 = Math.floor(fx), x1 = Math.min(W - 1, x0 + 1), dx = fx - x0;
            out[y * w + x] = Math.round((src[y0 * W + x0] * (1 - dx) + src[y0 * W + x1] * dx) * (1 - dy) + (src[y1 * W + x0] * (1 - dx) + src[y1 * W + x1] * dx) * dy);
        }
    }
    return out;
}

// تجميع المربعات المتقاربة (مثل groupRectangles في OpenCV)
function group(rects, minNeighbors) {
    const parent = rects.map((_, i) => i);
    const root = (i) => { while (parent[i] !== i) i = parent[i] = parent[parent[i]]; return i; };
    for (let i = 0; i < rects.length; i++) for (let j = i + 1; j < rects.length; j++) {
        const a = rects[i], b = rects[j], d = 0.1 * (Math.min(a.w, b.w) + Math.min(a.h, b.h));
        if (Math.abs(a.x - b.x) <= d && Math.abs(a.y - b.y) <= d && Math.abs(a.x + a.w - b.x - b.w) <= d && Math.abs(a.y + a.h - b.y - b.h) <= d) parent[root(i)] = root(j);
    }
    const sum = new Map();
    rects.forEach((r, i) => {
        const s = sum.get(root(i)) || { x: 0, y: 0, w: 0, h: 0, n: 0 };
        s.x += r.x; s.y += r.y; s.w += r.w; s.h += r.h; s.n++;
        sum.set(root(i), s);
    });
    return [...sum.values()].filter((s) => s.n > minNeighbors)
        .map((s) => ({ x: s.x / s.n, y: s.y / s.n, w: s.w / s.n, h: s.h / s.n, n: s.n }));
}

export function detectGray(c, gray, W, H, minNeighbors = 4) {
    const found = [];
    for (let scale = 1; W / scale >= c.win && H / scale >= c.win; scale *= 1.1) {
        const w = Math.round(W / scale), h = Math.round(H / scale);
        const img = resize(gray, W, H, w, h);
        const ii = new Int32Array((w + 1) * (h + 1));
        for (let y = 0; y < h; y++) {
            let row = 0;
            for (let x = 0; x < w; x++) { row += img[y * w + x]; ii[(y + 1) * (w + 1) + x + 1] = ii[y * (w + 1) + x + 1] + row; }
        }
        const sum = (x, y, bw, bh) => ii[(y + bh) * (w + 1) + x + bw] - ii[y * (w + 1) + x + bw] - ii[(y + bh) * (w + 1) + x] + ii[y * (w + 1) + x];
        const step = scale > 2 ? 1 : 2;
        for (let oy = 0; oy <= h - c.win; oy += step) for (let ox = 0; ox <= w - c.win; ox += step) {
            const pass = c.stages.every((st) => {
                let total = 0;
                for (const wk of st.weak) {
                    const [fx, fy, bw, bh] = c.features[wk.f];
                    const cell = (i, j) => sum(ox + fx + i * bw, oy + fy + j * bh, bw, bh);
                    const m = cell(1, 1);
                    const code = (cell(0, 0) >= m ? 128 : 0) | (cell(1, 0) >= m ? 64 : 0) | (cell(2, 0) >= m ? 32 : 0) | (cell(2, 1) >= m ? 16 : 0)
                        | (cell(2, 2) >= m ? 8 : 0) | (cell(1, 2) >= m ? 4 : 0) | (cell(0, 2) >= m ? 2 : 0) | (cell(0, 1) >= m ? 1 : 0);
                    total += wk.leaf[(wk.subset[code >> 5] & (1 << (code & 31))) ? 0 : 1];
                }
                return total >= st.threshold - 1e-5;
            });
            if (pass) found.push({ x: ox * scale, y: oy * scale, w: c.win * scale, h: c.win * scale });
        }
    }
    return group(found, minNeighbors);
}

// يرجع صورة مقصوصة على العينين فقط، أو null إن لم يُكتشف وجه
export async function cropAnimeEyes(buf) {
    const c = await loadCascade();
    const sharp = (await import('sharp')).default;
    const base = await sharp(buf, { failOn: 'none' }).rotate().toBuffer();
    const meta = await sharp(base).metadata();
    const scale = Math.min(1, 400 / Math.max(meta.width, meta.height));
    const W = Math.round(meta.width * scale), H = Math.round(meta.height * scale);
    const gray = await sharp(base).resize(W, H, { fit: 'fill' }).flatten({ background: '#fff' }).grayscale().normalise().extractChannel(0).raw().toBuffer();
    // نرفض الكشف الضعيف أو الوجه الصغير أو وجود أكثر من وجه، حتى لا يُقص جزء ليس عيوناً أو عيون شخصية أخرى
    const faces = detectGray(c, gray, W, H, 6);
    const face = faces[0];
    if (faces.length !== 1 || face.w < Math.min(W, H) * 0.2) return null;
    // موضع العينين داخل مربع الوجه
    const clamp = (v, max) => Math.max(0, Math.min(max, Math.round(v)));
    const left = clamp((face.x + face.w * 0.08) / scale, meta.width - 1);
    const top = clamp((face.y + face.h * 0.36) / scale, meta.height - 1);
    const width = Math.max(1, clamp(face.w * 0.84 / scale, meta.width - left));
    const height = Math.max(1, clamp(face.h * 0.30 / scale, meta.height - top));
    return sharp(base).extract({ left, top, width, height }).resize({ width: 1280 }).sharpen().jpeg({ quality: 95 }).toBuffer();
}
