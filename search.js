// محرك البحث: كلمة مفتاحية -> قائمة فيديوهات TikTok. لا ينزّل شيئاً ولا يستدعي yt-dlp
import { attempt, getJson, keys, TIKHUB, tikwmAbs } from './common.js';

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
            plays: Number(v.statistics?.play_count || 0), play: first(v.video?.play_addr), hd: '', url: videoUrl(author, id)
        };
    });
}
export function fromTikWM(j) {
    return (j?.data?.videos || []).map((v) => {
        const id = String(v.video_id || v.id || ''), author = String(v.author?.unique_id || '').trim();
        return {
            id, author, title: String(v.title || '').trim(), duration: Number(v.duration || 0), plays: Number(v.play_count || 0),
            play: tikwmAbs(v.play || v.hdplay), hd: tikwmAbs(v.hdplay), url: videoUrl(author, id)
        };
    });
}

function providers(q) {
    const k = keys(), list = [];
    if (k.tikhub) list.push({ name: 'TikHub', sig: k.tikhub, run: async () => fromTikHub(await getJson(
        `${TIKHUB()}/api/v1/tiktok/app/v3/fetch_video_search_result?${new URLSearchParams({ keyword: q, offset: '0', count: '20', sort_type: '0', publish_time: '0' })}`,
        { Authorization: 'Bearer ' + k.tikhub })) });
    const qs = new URLSearchParams({ keywords: q, count: '12', cursor: '0', hd: '1' });
    list.push({ name: k.tikwm ? 'TikWM-API' : 'TikWM-مجاني', sig: k.tikwm, run: async () => fromTikWM(await getJson(
        k.tikwm ? `https://api.tikwmapi.com/feed/search?${qs}` : `https://www.tikwm.com/api/feed/search?${qs}`,
        k.tikwm ? { 'x-tikwmapi-key': k.tikwm } : {})) });
    return list;
}

// يعيد { videos, failure }: failure يكون فارغاً إذا أجاب أي مصدر، ولو بلا نتائج
export async function searchTikTok(query, notes = []) {
    let failure = null, answered = false;
    for (const p of providers(query)) {
        try {
            const videos = (await attempt(p.name, 'search', p.sig, p.run, notes)).filter((v) => v.id && v.url);
            answered = true;
            if (videos.length) return { videos, failure: null };
            notes.push(`${p.name}: 0 نتائج لـ«${query}»`);
        } catch (e) { failure = failure || { kind: e?.kind || 'server', status: e?.status || 0 }; }
    }
    return { videos: [], failure: answered ? null : failure };
}
