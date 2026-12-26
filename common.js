// أدوات مشتركة لمحركي TikTok: طلبات HTTP وتصنيف الأخطاء وإيقاف المصدر الرافض وتسجيل الأزمنة
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BLOCK_MS = { auth: 30 * 60 * 1000, limit: 60 * 1000 };
const blocked = new Map();                       // المصدر:المهمة -> { until, sig, kind, status }

export class SourceError extends Error {
    constructor(kind, status, detail) { super(detail || kind); this.kind = kind; this.status = status || 0; }
}
export const resetSources = () => blocked.clear();

export function classify(status, j, text) {
    const msg = String(j?.msg || j?.message || j?.detail?.message || j?.detail || '');
    const info = (msg || text || '').replace(/\s+/g, ' ').slice(0, 250);
    const bad = !j || (j.code !== undefined && j.code !== 0 && j.code !== 200);
    if ([401, 402, 403].includes(status)) return new SourceError('auth', status, info);
    if (status === 429 || (bad && /limit|frequen|too many/i.test(msg))) return new SourceError('limit', status, info);
    if (bad && /api.?key|unauthor|forbidden|permission|quota|subscri|balance|expired token/i.test(msg)) return new SourceError('auth', status, info);
    if (status === 404 && !j) return new SourceError('server', status, info);
    if (bad && /removed|deleted|private|not exist|not found|unavailable|url parsing is failed/i.test(msg)) return new SourceError('unavailable', status, info);
    if (status >= 400 || bad) return new SourceError('server', status, info);
    return null;
}

export async function getJson(url, headers = {}, timeout = 25000) {
    let res, text;
    try {
        res = await fetch(url, { signal: AbortSignal.timeout(timeout), headers: { Accept: 'application/json', ...headers } });
        text = await res.text();
    } catch (e) { throw new SourceError('network', 0, `${e?.message || e} ${e?.cause?.code || ''}`); }
    let j = null; try { j = JSON.parse(text); } catch (e) {}
    const err = classify(res.status, j, text);
    if (err) {
        const cf = res.headers?.get?.('cf-mitigated');
        if (cf) err.message = `[Cloudflare ${cf}] ${err.message}`;
        throw err;
    }
    return j;
}

// يشغّل مصدراً واحداً: يتخطاه إن كان موقوفاً، ويسجل الزمن والنتيجة
export async function attempt(source, task, sig, fn, notes) {
    const id = `${source}:${task}`;
    const b = blocked.get(id);
    if (b && b.sig === sig && Date.now() < b.until) {
        notes.push(`${id}: متوقف مؤقتاً بعد HTTP ${b.status}`);
        throw new SourceError(b.kind, b.status, 'blocked');
    }
    const t0 = Date.now();
    try {
        let out;
        try { out = await fn(); }
        catch (e) {
            if (e?.kind !== 'limit') throw e;
            await sleep(1500);                   // إعادة واحدة فقط عند حد الطلبات اللحظي
            out = await fn();
        }
        console.log(`[tiktok] ${id} نجح خلال ${Date.now() - t0}ms`);
        return out;
    } catch (e) {
        const line = `${id}: ${e?.kind || 'error'}${e?.status ? ' HTTP ' + e.status : ''} (${Date.now() - t0}ms) ${String(e?.friendly || e?.message || e)}`.slice(0, 300);
        notes.push(line); console.error('[tiktok]', line);
        if (BLOCK_MS[e?.kind]) blocked.set(id, { until: Date.now() + BLOCK_MS[e.kind], sig, kind: e.kind, status: e.status });
        throw e;
    }
}

export const keys = () => ({
    tikhub: String(process.env.TIKHUB_API_KEY || '').trim(),
    tikwm: String(process.env.TIKWM_API_KEY || '').trim()
});
export const TIKHUB = () => String(process.env.TIKHUB_BASE_URL || 'https://api.tikhub.io').replace(/\/+$/, '');
export const tikwmAbs = (u) => (String(u || '').startsWith('/') ? 'https://www.tikwm.com' + u : String(u || ''));
