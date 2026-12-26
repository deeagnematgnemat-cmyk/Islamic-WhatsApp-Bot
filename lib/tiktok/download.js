// محرك التنزيل: رابط فيديو TikTok حقيقي -> ملفات في مجلد. لا يقبل كلمات بحث ولا هاشتاقات
import fs from 'fs';
import path from 'path';
import { execFile } from 'child_process';
import { attempt, getJson, keys, TIKHUB, tikwmAbs, SourceError } from './common.js';

export function isTikTokVideoUrl(url) {
    let u; try { u = new URL(String(url)); } catch (e) { return false; }
    const h = u.hostname.toLowerCase();
    if (!/^https?:$/.test(u.protocol) || !(h === 'tiktok.com' || h.endsWith('.tiktok.com'))) return false;
    if (h === 'vm.tiktok.com' || h === 'vt.tiktok.com') return /^\/[\w-]+/.test(u.pathname);
    return /^\/(@[^/]*\/(video|photo)\/\d+|t\/[\w-]+|v\/\d+|embed\/(v2\/)?\d+)/.test(u.pathname);
}

// فحص سلامة الفيديو: ترويسة mp4 ثم ffprobe إن كان متوفراً (مسار فيديو ومدة)
export async function verifyVideo(file, ffprobe = 'ffprobe') {
    let head;
    try {
        if (fs.statSync(file).size <= 20000) return false;
        const fd = fs.openSync(file, 'r'); head = Buffer.alloc(12); fs.readSync(fd, head, 0, 12, 0); fs.closeSync(fd);
    } catch (e) { return false; }
    if (head.subarray(4, 8).toString('latin1') !== 'ftyp') return false;
    return new Promise((resolve) => execFile(ffprobe, ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=codec_type:format=duration', '-of', 'json', file], { timeout: 30000 }, (err, out) => {
        if (err) return resolve(err.code === 'ENOENT');
        try { const j = JSON.parse(out); if (!j.streams?.length || !(Number(j.format?.duration) > 0)) return resolve(false); } catch (e) { return resolve(false); }
        // فك ترميز كامل لكشف الملفات المبتورة
        const ffmpeg = ffprobe.replace(/ffprobe((\.exe)?)$/, 'ffmpeg$1');
        execFile(ffmpeg, ['-v', 'error', '-xerror', '-i', file, '-f', 'null', '-'], { timeout: 90000 }, (er, o, errOut) => resolve(er ? er.code === 'ENOENT' : !/partial file|Invalid NAL|moov atom/i.test(errOut)));
    }));
}

function apiProviders(url) {
    const k = keys(), list = [];
    if (k.tikhub) list.push({ name: 'TikHub', sig: k.tikhub, run: async () => {
        const j = await getJson(`${TIKHUB()}/api/v1/tiktok/app/v3/fetch_one_video_by_share_url?share_url=${encodeURIComponent(url)}`, { Authorization: 'Bearer ' + k.tikhub }, 30000);
        const a = j?.data?.aweme_detail || j?.data?.aweme_details?.[0];
        if (!a) throw new SourceError('unavailable', 200, 'لا توجد بيانات للفيديو');
        const images = (a.image_post_info?.images || []).map((i) => i.display_image?.url_list?.[0]).filter(Boolean);
        return { video: a.video?.play_addr?.url_list?.[0] || '', images, title: a.desc, author: a.author?.nickname };
    } });
    list.push({ name: k.tikwm ? 'TikWM-API' : 'TikWM-مجاني', sig: k.tikwm, run: async () => {
        const qs = 'hd=1&url=' + encodeURIComponent(url);
        const d = (await getJson(k.tikwm ? `https://api.tikwmapi.com/?${qs}` : `https://www.tikwm.com/api/?${qs}`, k.tikwm ? { 'x-tikwmapi-key': k.tikwm } : {}, 30000))?.data;
        if (!d) throw new SourceError('unavailable', 200, 'لا توجد بيانات للفيديو');
        return { video: tikwmAbs(d.hdplay || d.play), images: (d.images || []).map(tikwmAbs), title: d.title, author: d.author?.nickname };
    } });
    return list;
}

const empty = (dir) => { for (const n of fs.readdirSync(dir)) fs.rmSync(path.join(dir, n), { recursive: true, force: true }); };

// ytdlp(): دالة تنزّل إلى dir وتعيد النتيجة المجمّعة. getBuf وcollect من محرك التنزيل المشترك
export async function downloadTikTok(url, dir, { ytdlp, getBuf, collect, ffprobe, maxBytes }, notes = []) {
    if (!isTikTokVideoUrl(url)) throw new SourceError('badurl', 0, 'ليس رابط فيديو تيك توك');
    const errors = [];
    try {
        return await attempt('yt-dlp', 'download', '', async () => {
            try { return await ytdlp(); }
            catch (e) {
                const t = `${e?.debug || ''} ${e?.message || ''}`;
                const kind = /private|removed|deleted|unavailable|does not exist|not available|status code 10204/i.test(t) ? 'unavailable'
                    : /timed out|ECONN|ENOTFOUND|network|مهلة/i.test(t) ? 'network' : 'server';
                const x = new SourceError(kind, 0, t.trim().slice(-200)); x.cause = e; throw x;
            }
        }, notes);
    } catch (e) { if (/كبير جداً/.test(e.cause?.friendly || '')) throw e.cause; errors.push(e); }
    for (const p of apiProviders(url)) {
        try {
            return await attempt(p.name, 'download', p.sig, async () => {
                empty(dir);
                const r = await p.run();
                if (r.images?.length) {
                    let i = 0;
                    for (const u of r.images.slice(0, 10)) {
                        try { fs.writeFileSync(path.join(dir, `tk${String(++i).padStart(2, '0')}.jpg`), await getBuf(u, { timeout: 60000, max: 20 * 1048576 })); } catch (e) {}
                    }
                } else {
                    if (!r.video) throw new SourceError('unavailable', 200, 'لا يوجد رابط فيديو');
                    const file = path.join(dir, 'tk01.mp4');
                    try { fs.writeFileSync(file, await getBuf(r.video, { timeout: 5 * 60 * 1000, max: maxBytes })); }
                    catch (e) { if (e?.friendly) throw e; throw new SourceError('network', e?.status, 'تعذر تنزيل ملف الفيديو'); }
                    if (!await verifyVideo(file, ffprobe)) throw new SourceError('server', 0, 'ملف فارغ أو تالف');
                }
                const out = collect(dir);
                if (!out.videos.length && !out.images.length) throw new SourceError('server', 0, 'لم ينزل أي ملف');
                out.title = String(r.title || '').trim(); out.author = String(r.author || '').trim();
                return out;
            }, notes);
        } catch (e) { if (e?.friendly) throw e; errors.push(e); }
    }
    const err = new SourceError(errors.some((e) => e.kind === 'unavailable') ? 'unavailable' : errors.at(-1)?.kind, errors.at(-1)?.status, notes.join(' | '));
    err.first = errors[0]?.cause;
    throw err;
}
