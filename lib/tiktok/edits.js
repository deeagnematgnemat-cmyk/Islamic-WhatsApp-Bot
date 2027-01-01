// محرك إيديتات .ايدت: أسماء متعددة اللغات ← بحث على مراحل ← فلترة ← ترتيب حسب التفاعل والجودة
const norm = (s) => String(s || '').normalize('NFKC').toLowerCase()
    .replace(/[\u064B-\u065F\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه');
const squash = (s) => norm(s).replace(/[^\p{L}\p{M}\p{N}]/gu, '');
const words = (s) => norm(s).split(/[^\p{L}\p{M}\p{N}]+/u).filter(Boolean);

// ------------------------------------------------ الأسماء (AniList: الإنجليزي والرومنة والياباني)
export async function resolveNames(input, en, fetcher = fetch) {
    const out = { main: en || input, native: '', series: '', variants: [...new Set([input, en].filter(Boolean))] };
    try {
        const res = await fetcher('https://graphql.anilist.co', {
            method: 'POST', signal: AbortSignal.timeout(8000),
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({
                query: 'query($s:String){Character(search:$s){name{full native alternative}media(perPage:1,sort:POPULARITY_DESC){nodes{title{romaji english}}}}}',
                variables: { s: out.main }
            })
        });
        const c = (await res.json())?.data?.Character;
        if (!c) return out;
        const names = [c.name?.full, c.name?.native, ...(c.name?.alternative || [])].filter(Boolean);
        const known = new Set(names.flatMap(words));
        if (!words(out.main).every((w) => known.has(w))) return out;        // تجاهل الشخصية غير المطابقة
        const title = c.media?.nodes?.[0]?.title;
        out.native = c.name?.native || '';
        out.series = title?.english || title?.romaji || '';
        out.main = c.name?.full || out.main;
        out.variants = [...new Set([...out.variants, c.name?.full, out.native].filter(Boolean))];
    } catch (e) {}                                                          // بدون AniList نكمل بالاسم المكتوب
    return out;
}

// ------------------------------------------------ صيغ البحث (كل مرحلة تُجرَّب فقط إذا لم تكفِ السابقة)
export function buildStages(input, n) {
    const m = n.main;
    const stages = [
        [`${m} edit`, `${m} 4k edit`, `${m} amv edit`, `${m} velocity edit`, `${m} tiktok edit`],
        [`${m} twixtor edit`, `${m} phonk edit`, `${m} smooth edit`, n.native && `${n.native} edit`, /[\u0600-\u06FF]/.test(input) && `${input} ايدت`],
        [`${m} viral anime edit`, `${m} trending edit`, `${m} quality edit`, `${m} after effects edit`, `${m} cc edit`, `${m} manga edit`, n.series && `${m} ${n.series} edit`]
    ];
    return stages.map((s) => [...new Set(s.filter(Boolean).map((q) => q.toLowerCase()))]);
}

// ------------------------------------------------ الفلترة
const EDIT_SIGNAL = /edit|[ae]mv\b|\b[mg]mv\b|velocity|twixtor|phonk|4k|capcut|alightmotion|aftereffects|after effects|エディット|編集|[اإ]ي?دي?ت|تصميم|مونتاج/i;
const JUNK = /tutorial|how ?to|preset|project ?file|reaction|cosplay|drawing|speedpaint|fan ?art|unboxing|figure|theory|explained|review|recap|quiz|gameplay|walkthrough|wallpaper|شرح|طريقة|رسم|كوسبلاي|ملخص/i;
const OTHER_REGIONS = new Set(['IN', 'PK', 'BD', 'NP', 'LK']);
const OTHER_TAGS = /hindi|hindustan|bollywood|urdu|bangla|tamil|telugu/i;

// عربي وإنجليزي ورومنة ويابانية فقط
export function allowedLanguage(v) {
    const t = String(v.title || '').normalize('NFKC');
    if (OTHER_REGIONS.has(String(v.region || '').toUpperCase()) || OTHER_TAGS.test(t) || /[ٹڈڑںھہۃےۓ]/.test(t)) return false;
    return !/(?![\p{Script=Latin}\p{Script=Arabic}\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Common}\p{Script=Inherited}])\p{L}/u.test(t);
}

// 2 = الاسم كاملاً، 1 = جزء مميز منه، 0 = غير مذكور
export function nameMatch(title, variants) {
    const all = squash(title), tokens = new Set(words(title));
    if (variants.some((n) => squash(n).length > 1 && all.includes(squash(n)))) return 2;
    return variants.some((n) => words(n).some((w) => w.length >= 4 && tokens.has(w))) ? 1 : 0;
}

export function acceptable(v, variants) {
    if (!v.id || !v.url) return false;
    if (v.duration && (v.duration < 5 || v.duration > 90)) return false;
    if (JUNK.test(v.title) || !EDIT_SIGNAL.test(v.title) || !allowedLanguage(v)) return false;
    if (v.size && v.duration && v.size / v.duration < 60 * 1024) return false;   // معدل بيانات ضعيف = جودة رديئة
    return nameMatch(v.title, variants) > 0;
}

// مستويان للشهرة: لا نقبل ما دون الثاني إطلاقاً
const POPULAR = (v) => v.plays >= 50000 || v.likes >= 3000;
const DECENT = (v) => v.plays >= 5000 || v.likes >= 300;

export function scoreEdit(v, variants, now = Date.now()) {
    const plays = v.plays || 0, likes = v.likes || 0;
    const popularity = Math.log10(likes + 1) * 2 + Math.log10(plays + 1);
    const engagement = plays ? Math.min((likes + 3 * (v.comments || 0) + 4 * (v.shares || 0) + 3 * (v.saves || 0)) / plays, 0.4) * 10 : 0;
    const quality = (v.hd ? 0.5 : 0) + (/4k|hq|high quality|twixtor|smooth/i.test(v.title) ? 0.5 : 0);
    const head = (v.position < 5 ? 1 : 0) + Math.min(v.hits || 1, 4) * 0.5;            // رأس البحث ومتكرر بين الصيغ
    const fresh = v.created && now / 1000 - v.created < 180 * 86400 ? 0.5 : 0;
    return popularity + engagement + quality + head + fresh + (nameMatch(v.title, variants) === 2 ? 1.5 : 0);
}

// ------------------------------------------------ الجمع
export async function collectEdits({ input, names, notes, search, hashtag, want = 12, pause = 1300 }) {
    const found = new Map();
    let failure = null, calls = 0;
    const add = (list) => list.forEach((v, position) => {
        const old = found.get(v.id);
        if (old) { old.hits++; old.position = Math.min(old.position, position); }
        else if (acceptable(v, names.variants)) found.set(v.id, { ...v, hits: 1, position });
    });
    const popularCount = () => [...found.values()].filter(POPULAR).length;
    const wait = () => (calls++ ? new Promise((r) => setTimeout(r, pause)) : null);
    for (const [i, stage] of buildStages(input, names).entries()) {
        for (const q of stage) {
            await wait();
            const r = await search(q, notes);
            add(r.videos);
            failure = r.failure;
            if (failure) break;
        }
        if (i === 0) { await wait(); add(await hashtag(`${names.main} edit`, notes)); }
        if (failure || popularCount() >= want) break;
    }
    const all = [...found.values()].map((v) => ({ ...v, score: scoreEdit(v, names.variants) })).sort((a, b) => b.score - a.score);
    const pool = [...all.filter(POPULAR), ...all.filter((v) => !POPULAR(v) && DECENT(v))];
    return { pool, failure: pool.length ? null : failure };
}

// ------------------------------------------------ التنويع: لا تتكرر المقاطع المرسلة، وصانع واحد لكل مقطع
const history = new Map();
export function order(key, pool) {
    const sent = history.get(key) || new Set();
    const fresh = pool.filter((v) => !sent.has(v.id)), old = pool.filter((v) => sent.has(v.id));
    const authors = new Set(), first = [], rest = [];
    for (const v of fresh) (authors.has(v.author) ? rest : (authors.add(v.author), first)).push(v);
    return [...first, ...rest, ...old];
}
export function remember(key, ids) {
    const sent = history.get(key) || new Set();
    ids.forEach((id) => sent.add(id));
    history.delete(key); history.set(key, new Set([...sent].slice(-30)));
    if (history.size > 200) history.delete(history.keys().next().value);
}
