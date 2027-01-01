// محرك البحث: كلمة مفتاحية -> قائمة فيديوهات TikTok. لا ينزّل شيئاً ولا يستدعي yt-dlp
import { attempt, getJson, keys, sleep, TIKHUB, tikwmAbs } from './common.js';

const videoUrl = (user, id) => (user && /^\d+$/.test(id) ? `https://www.tiktok.com/@${user}/video/${id}` : '');
const first = (o) => String(o?.url_list?.[0] || '');

// يجمع عناصر aweme من رد TikHub مهما كان عمقها
function awemes(o, out = [], depth = 0) {
    if (!o || typeof o !== 'object' || depth > 8) return out;
    if (o.aweme_id && o.video) { out.push(o); return out; }
    for (const v of Object.values(o)) awemes(v, out, depth + 1);
    return out;
}
export function fromTikHub(j) {
    return awemes(j?.data).map((v) => {
        const id = String(v.aweme_id), author = String(v.author?.unique_id || '');
        return {
            id, author, title: String(v.desc || '').trim(), duration: Math.round(Number(v.video?.duration || 0) / 1000),
            plays: Number(v.statistics?.play_count || 0), likes: Number(v.statistics?.digg_count || 0), region: String(v.region || ''), comments: Number(v.statistics?.comment_count || 0), shares: Number(v.statistics?.share_count || 0), saves: Number(v.statistics?.collect_count || 0), created: Number(v.create_time || 0), play: first(v.video?.play_addr), hd: '', url: videoUrl(author, id)
        };
    });
}
export function fromTikWM(j) {
    return (j?.data?.videos || []).map((v) => {
        const id = String(v.video_id || v.id || ''), author = String(v.author?.unique_id || '').trim();
        return {
            id, author, title: String(v.title || '').trim(), duration: Number(v.duration || 0), plays: Number(v.play_count || 0), likes: Number(v.digg_count || 0), region: String(v.region || ''), comments: Number(v.comment_count || 0), shares: Number(v.share_count || 0), saves: Number(v.collect_count || 0), created: Number(v.create_time || 0), size: Number(v.hd_size || v.size || 0),
            play: tikwmAbs(v.play || v.hdplay), hd: tikwmAbs(v.hdplay), url: videoUrl(author, id)
        };
    });
}

// بحث الهاشتاق في TikWM المجاني: مسار عام مستقل عن feed/search (طلبان، ويتوقف عند أي رفض)
async function hashtag(q, pages = 1) {
    const tag = q.replace(/[^\p{L}\p{N}_]/gu, '');
    if (!tag) return [];
    const get = (p, params) => getJson(`https://www.tikwm.com/api/${p}?${new URLSearchParams(params)}`);
    const id = (await get('challenge/search', { keywords: tag, count: '5', cursor: '0' }))?.data?.challenge_list?.[0]?.id;
    if (!id) return [];
    await sleep(1300);                           // طلب واحد تقريباً كل ثانية
    const out = [];
    let cursor = '0';
    for (let i = 0; i < pages; i++) {
        if (i) await sleep(1300);
        let j;
        try { j = await get('challenge/posts', { challenge_id: id, count: '20', cursor }); }
        catch (e) { if (out.length) break; throw e; }   // نحتفظ بما وصل من الصفحات السابقة
        out.push(...fromTikWM(j));
        if (!j?.data?.hasMore) break;
        cursor = String(j.data.cursor);
    }
    return out;
}

// مقاطع هاشتاق الإيديت (لأمر .ايدت): فشله لا يوقف البحث العادي
export async function hashtagTikTok(query, notes = []) {
    try { return await attempt('TikWM-هاشتاق', 'popular', '', () => hashtag(query, 3), notes); }
    catch (e) { return []; }
}

function providers(q, popular) {
    const k = keys(), list = [];
    if (k.tikhub) list.push({ name: 'TikHub', sig: k.tikhub, run: async () => fromTikHub(await getJson(
        `${TIKHUB()}/api/v1/tiktok/app/v3/fetch_video_search_result?${new URLSearchParams({ keyword: q, offset: '0', count: '20', sort_type: '0', publish_time: '0' })}`,
        { Authorization: 'Bearer ' + k.tikhub })) });
    const qs = new URLSearchParams({ keywords: q, count: popular ? '30' : '12', cursor: '0', hd: '1' });
    list.push({ name: k.tikwm ? 'TikWM-API' : 'TikWM-مجاني', sig: k.tikwm, run: async () => fromTikWM(await getJson(
        k.tikwm ? `https://api.tikwmapi.com/feed/search?${qs}` : `https://www.tikwm.com/api/feed/search?${qs}`,
        k.tikwm ? { 'x-tikwmapi-key': k.tikwm } : {})) });
    if (!k.tikwm) list.push({ name: 'TikWM-هاشتاق', sig: '', run: () => hashtag(q) });
    return list;
}

// يعيد { videos, failure }: failure يكون فارغاً إذا أجاب أي مصدر، ولو بلا نتائج
export async function searchTikTok(query, notes = [], { popular = false } = {}) {
    let failure = null, answered = false;
    for (const p of providers(query, popular)) {
        try {
            const videos = (await attempt(p.name, 'search', p.sig, p.run, notes)).filter((v) => v.id && v.url);
            answered = true;
            if (videos.length) return { videos, failure: null };
            notes.push(`${p.name}: 0 نتائج لـ«${query}»`);
        } catch (e) { failure = failure || { kind: e?.kind || 'server', status: e?.status || 0 }; }
    }
    return { videos: [], failure: answered ? null : failure };
}
