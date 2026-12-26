// ============ features.js : الملصقات + التنزيل + الذكاء الاصطناعي ============
import fs from 'fs';
import { gifMedia } from './gifform.js';
import { styledFor, styledAlert } from './forms.js';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import pino from 'pino';
import { execFile, spawn } from 'child_process';
import zlib from 'zlib';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { Sticker, StickerTypes } from 'wa-sticker-formatter';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import * as BaileysNs from '@whiskeysockets/baileys';
import { sendSectionWithButtons, sendPackCard, sendImageCarousel, sendVideoCarousel, sendImageWithButtons } from './menu.js';
import { DlError, warmupYtdlp } from './lib/dl.js';
import { buildMoreDownloadHandlers, MORE_COMMANDS, MORE_LINK_COMMANDS, MORE_HEAVY } from './moredl.js';
import { cmdYtSearch } from './ytsearch.js';
import { cmdSoundSticker, cmdSoundSearch } from './soundsticker.js';
import { CHARACTERS } from './animeData.js';

const PACK = '『✦』 𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉 『✦』';
const AUTHOR = 'Eren Bot';
const TMP = os.tmpdir();
const FFMPEG = process.env.FFMPEG_PATH || (fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg');
const UA = 'Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0 Mobile Safari/537.36';
const MAX_DL = Infinity;                 // التنزيل غير محدود الحجم

// إعدادات الذكاء الاصطناعي (اختيارية): متغيرات البيئة في Railway
//   AI_API_KEY  مفتاح خدمة متوافقة مع OpenAI (OpenAI / Groq / OpenRouter / Gemini ...)
//   AI_API_URL  الرابط الأساسي (الافتراضي https://api.openai.com/v1)
//   AI_MODEL    اسم النموذج (الافتراضي gpt-4o-mini)
// بدون مفتاح يستخدم خدمة مجانية بدون مفتاح (pollinations) وقد تكون أبطأ وأقل ثباتاً.

const norm = (s) => s.replace(/[أإآا]/g, 'ا');

// ---------------------------------------------------------------- الأوامر والاختصارات
const COMMANDS = {
    // الملصقات
    'ملصق': ['s', 'ستكر'], 'دائري': ['round'], 'سرقة': ['steal', 'سرقه'], 'لصورة': ['toimage', 'img'], 'ايموجي': ['emoji'],
    'كتابة': ['ttp'], 'باك': ['stickerpack'], 'حزمة': ['pack'], 'حزمة_متحركة': [], 'ملصقات': [], 'ملصق_صوتي': [], 'بحث_صوتي': [],
    // الصور
    'صور': [], 'صورة': ['image'], 'خلفية': ['wallpaper'], 'بنتريست': ['pinterest'], 'بروفايل': ['pfp'], 'انمي': ['anime'],
    'تحسين': ['enhance', 'تحسين_الصورة', 'جودة'], 'تحسين_4k': [], 'تغبيش': ['blur'], 'ابيض_اسود': ['bw'], 'ضغط': ['compress'], 'صيغة': ['convert'],
    'قراءة': ['ocr'], 'ترجمة_صورة': ['trimg'], 'صورتي': ['myavatar'], 'صورته': ['avatar'],
    // التنزيل: أمر واحد فقط (.بحث_يوت) والباقي أزرار تفاعلية
    'تحميل': [], 'بحث_يوت': [],
    // الذكاء الاصطناعي
    'اسأل': ['ai'], 'تخيل': ['imagine'], 'تلخيص': ['sum'], 'ترجمة': ['tr'],
    'صحح': ['fix'], 'شرح': ['explain'], 'اكتب': ['write'], 'ذكاء': [],
    'لخص_النقاش': [], 'حكم': [], 'اعراب': [], 'فصحى': [], 'اختبرني': [], 'رشح_انمي': [], 'قصة': ['قصه'], 'فرغ': [],
    // إضافات
    'ميم_ملصق': ['memesticker'], 'حذف_خلفية': ['removebg', 'rmbg'], 'فلتر': ['filter'], 'وصف_صورة': ['describe'], 'نطق': ['tts', 'speak'], 'شخصية': ['persona']
};
Object.assign(COMMANDS, MORE_COMMANDS);   // أوامر قسم التنزيل الإضافية (moredl.js)
const CANON = {};   // الاسم (أو الاختصار) المُطبَّع -> الاسم الأساسي
for (const [name, aliases] of Object.entries(COMMANDS)) {
    CANON[norm(name)] = name;
    for (const a of aliases) CANON[norm(a)] = name;
}
CANON['11'] = 'ملصقات'; CANON['13'] = 'تحميل'; CANON['14'] = 'ذكاء'; CANON['15'] = 'صور';
export const featureCommandNames = Object.keys(CANON);

// أوامر تقبل رابطاً بعدها: لا تحذفها حماية الروابط (وإلا لا يستطيع الأعضاء استخدام التنزيل)
const LINK_COMMANDS = new Set(['تلخيص', 'بحث_يوت', ...MORE_LINK_COMMANDS]);
export function isFeatureLinkCommand(body) {
    const t = String(body || '').trim();
    if (!t.startsWith('.')) return false;
    const first = norm(t.slice(1).trim().split(/\s+/)[0].toLowerCase());
    const canon = CANON[first];
    return !!canon && LINK_COMMANDS.has(canon);
}

// ---------------------------------------------------------------- نصوص الأقسام
export const STICKER_SECTION = `🏷️ 𝑺𝑻𝑰𝑪𝑲𝑬𝑹𝑺  ┊  ⋆｡˚ ❀ قِـسْـمُ الـمَـلْـصَـقَـات ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ صناعة الملصقات
◦ 🖼️ .ملصق | .s
◦ 🥷 .سرقة [اسم]
◦ 😀 .ايموجي 😎
◦ ✍️ .كتابة <نص>
◦ 🖼️ .لصورة
◦ ⭕ .دائري
◦ 🔊 .ملصق_صوتي

❖ 𝟎𝟐 ┊ الحزم
◦ 🗂️ .باك [اسم]
◦ 📦 .حزمة <اسم الشخصية>
◦ 🎞️ .حزمة_متحركة <اسم أو تصنيف>

❖ 𝟎𝟑 ┊ التعديل
◦ 😂 .ميم_ملصق <نص فوق> | <نص تحت>
◦ ✂️ .حذف_خلفية
◦ 🎨 .فلتر <النوع>

💡 أرسل الأمر مع الصورة أو رد على صورة/فيديو/ملصق.

┈┈┈┈┈┈┈┈┈
𝑺𝑻𝑰𝑪𝑲𝑬𝑹𝑺`;

export const IMAGE_SECTION = `🖼️ 𝑰𝑴𝑨𝑮𝑬𝑺  ┊  ⋆｡˚ ❀ قِـسْـمُ الـصُّـوَر ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ البحث والجلب
◦ 🔎 .صورة [عدد] <بحث>
◦ 📌 .بنتريست [عدد] <بحث>
◦ 📱 .خلفية [عدد] <بحث>
◦ 🧑‍🎤 .بروفايل [عدد] <اسم>
◦ 🎌 .انمي [اسم]

❖ 𝟎𝟐 ┊ التعديل
◦ ✨ .تحسين
◦ 🌫️ .تغبيش [1-60]
◦ ⚫ .ابيض_اسود
◦ 🗜️ .ضغط [5-90]
◦ 🔄 .صيغة png|jpg|webp
◦ 📖 .قراءة [لغة]
◦ 🌐 .ترجمة_صورة [لغة]

❖ 𝟎𝟑 ┊ صور الحسابات
◦ 👤 .صورتي
◦ 👥 .صورته @عضو

💡 أوامر التعديل: أرسل الصورة مع الأمر أو رد على صورة به.

┈┈┈┈┈┈┈┈┈
𝑰𝑴𝑨𝑮𝑬𝑺`;

export const DOWNLOAD_SECTION = `📥 𝑫𝑶𝑾𝑵𝑳𝑶𝑨𝑫𝑺  ┊  ⋆｡˚ ❀ قِـسْـمُ الـتَّـنْـزِيـل ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ يوتيوب وبحث
◦ 🔍 .بحث_يوت <اسم الفيديو>
◦ 🔗 .بحث_يوت <رابط>
◦ 🎥 الجودات ↞ 360p • 480p • 720p • 1080p (مقطع جاهز في واتساب)
◦ 🎧 صوت MP3 ↞ تحميل الصوت فقط

❖ 𝟎𝟐 ┊ مواقع التواصل
◦ 🎵 .تيك <رابط>
◦ 📸 .انستا <رابط>
◦ 📘 .فيس <رابط>
◦ 🐦 .تويتر <رابط>
◦ 👻 .سناب <رابط>
◦ 📌 .بنتريست_تنزيل <رابط>
◦ 🎶 .ساوند <رابط>
◦ 📁 .ميديافاير <رابط>
◦ 🔗 .حمل <رابط>

❖ 𝟎𝟑 ┊ الصوتيات
◦ 🎵 .اغنية <اسم>
◦ 🎙️ .محاضرة <اسم>
◦ 📖 .سورة <اسم أو رقم> [القارئ]
◦ 🎙️ .قارئ
◦ 🕌 .اذان [مكة|المدينة|الأقصى|مصر]
◦ 🎼 .كلمات <اسم الأغنية>

❖ 𝟎𝟒 ┊ أدوات
◦ 🖼️ .غلاف <رابط>
◦ 📋 .معلومات_فيديو <رابط>
◦ 🎬 .ايدت <اسم الشخصية>
◦ 🎧 .لصوت

💡 مثال: .بحث_يوت إيرين ييغر • .تيك https://... • .سورة الكهف ماهر
📌 يمكنك أيضاً الرد على رسالة فيها رابط بالأمر.
🎧 أضف كلمة صوت بعد الرابط لتحميل الصوت فقط من أي موقع.

┈┈┈┈┈┈┈┈┈
𝑫𝑶𝑾𝑵𝑳𝑶𝑨𝑫𝑺`;

export const AI_SECTION = `🤖 𝑨𝑰  ┊  ⋆｡˚ ❀ قِـسْـمُ الـذَّكَـاءِ الاصْـطِـنَـاعِـيّ ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ المحادثة والصور
◦ 💬 .اسأل <سؤال>
◦ 🎨 .تخيل <وصف>

❖ 𝟎𝟐 ┊ النصوص واللغة
◦ 📝 .تلخيص <نص أو رابط>
◦ ✍️ .اكتب <طلبك>
◦ 🌐 .ترجمة [لغة] <نص>
◦ ✅ .صحح <نص>
◦ 💡 .شرح <موضوع>
◦ 🖼️ .وصف_صورة
◦ 🔊 .نطق <نص>
◦ 🎭 .شخصية <الاسم> | <رسالة>

❖ 𝟎𝟑 ┊ الأدوات الذكية
◦ 🗒️ .لخص_النقاش
◦ ⚖️ .حكم <موضوع أو رد>
◦ 📚 .اعراب <جملة>
◦ 🖋️ .فصحى <نص>
◦ ❔ .اختبرني <موضوع>
◦ 🎌 .رشح_انمي <ذوقك>
◦ 📖 .قصة <فكرة>
◦ 🎙️ .فرغ
◦ 🎧 .مؤثرات

💡 يمكنك الرد على رسالة بالأمر بدل كتابة النص.
🌐 اللغات: عربي، انجليزي، فرنسي، تركي، اسباني، الماني، روسي، ياباني، كوري...

┈┈┈┈┈┈┈┈┈
𝑨𝑰`;

// ---------------------------------------------------------------- أدوات عامة
const run = (file, args, timeout = 60000) => new Promise((resolve, reject) => {
    execFile(file, args, { timeout, maxBuffer: 64 * 1024 * 1024 }, (err, stdout, stderr) => {
        if (err) { err.stderr = String(stderr || ''); return reject(err); }
        resolve({ stdout: String(stdout || ''), stderr: String(stderr || '') });
    });
});
const rm = (...files) => { for (const f of files) { try { fs.rmSync(f, { force: true }); } catch (e) {} } };
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
const URL_RE = /https?:\/\/[^\s<>"'،]+/i;

async function http(url, opts = {}) {
    const tmo = opts.timeout || 30000;
    const attempts = tmo <= 30000 ? 3 : 1;   // طلبات البحث/API القصيرة تُعاد تلقائياً، أما التنزيلات الكبيرة فمرة واحدة
    let lastErr;
    for (let i = 0; i < attempts; i++) {
        try {
            const res = await fetch(url, {
                redirect: 'follow',
                signal: AbortSignal.timeout(tmo),
                ...opts,
                // من المحاولة الثانية: اتصال جديد (يتجاوز اتصالاً قديماً ميتاً كان يسبب فشل الطلب الثاني)
                headers: { 'User-Agent': UA, ...(opts.headers || {}), ...(i ? { Connection: 'close' } : {}) }
            });
            if (i < attempts - 1 && (res.status === 429 || (res.status >= 502 && res.status <= 504))) {
                await new Promise((r) => setTimeout(r, 900 * (i + 1)));
                continue;
            }
            return res;
        } catch (e) {
            lastErr = e;
            if (e?.name === 'TimeoutError' || i === attempts - 1) break;
            await new Promise((r) => setTimeout(r, 700 * (i + 1)));
        }
    }
    throw lastErr;
}
async function httpJson(url, opts) {
    const res = await http(url, opts);
    if (!res.ok) throw new Error('HTTP ' + res.status);
    return await res.json();
}
async function httpBuffer(url, max = MAX_DL, opts = {}) {
    const res = await http(url, { timeout: 60 * 60 * 1000, ...opts });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const len = Number(res.headers.get('content-length') || 0);
    if (len && len > max) throw new Error('TOO_BIG');
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length > max) throw new Error('TOO_BIG');
    return { buf, type: (res.headers.get('content-type') || '').split(';')[0].trim() };
}

// ---------------------------------------------------------------- وسائط الرسائل
function unwrap(m) {
    while (m && (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.documentWithCaptionMessage)) {
        m = (m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.documentWithCaptionMessage).message;
    }
    return m;
}
function getTarget(c, kinds) {
    const own = unwrap(c.msg.message);
    const quoted = unwrap(own?.extendedTextMessage?.contextInfo?.quotedMessage);
    for (const m of [own, quoted]) {
        if (!m) continue;
        for (const k of kinds) {
            if (!m[k]) continue;
            if (k === 'documentMessage' && !/^(image|video)\//.test(m[k].mimetype || '')) continue;
            return { kind: k, node: m[k], container: m };
        }
    }
    return null;
}
const download = (c, t) => downloadMediaMessage(
    { key: c.msg.key, message: t.container }, 'buffer', {},
    { logger: pino({ level: 'silent' }), reuploadRequest: c.sock.updateMediaMessage }
);
const quotedText = (c) => {
    const q = unwrap(unwrap(c.msg.message)?.extendedTextMessage?.contextInfo?.quotedMessage);
    return q?.conversation || q?.extendedTextMessage?.text || q?.imageMessage?.caption || q?.videoMessage?.caption || '';
};
const ANY_KINDS = ['imageMessage', 'videoMessage', 'stickerMessage', 'documentMessage'];
const NEED_ANY = '📌 أرسل صورة أو فيديو مع الأمر، أو رد على صورة/فيديو/ملصق به.';

// ---------------------------------------------------------------- الملصقات
async function makeSticker(buffer, type, extra = {}) {
    const st = new Sticker(buffer, { pack: PACK, author: AUTHOR, type, quality: 60, ...extra });
    return await st.toBuffer();
}

async function getSharp() {
    try { return (await import('sharp')).default; } catch (e) { return null; }
}

async function ffImage(buf, filter) {
    const id = uid();
    const inp = path.join(TMP, `in_${id}.bin`), out = path.join(TMP, `out_${id}.png`);
    fs.writeFileSync(inp, buf);
    try {
        await run(FFMPEG, ['-y', '-v', 'error', '-i', inp, '-frames:v', '1', '-vf', filter, out], 60000);
        return fs.readFileSync(out);
    } finally { rm(inp, out); }
}

// ملصق الفيديو: WebP متحرك 512×512، وتُخفَّض الجودة حتى يبقى أقل من 1MB لأن واتساب لا يعرض الأكبر منه
async function videoSticker(buffer, maxBytes = 1000000) {
    const id = uid();
    const inp = path.join(TMP, `in_${id}.bin`), out = path.join(TMP, `out_${id}.webp`);
    const bundled = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
    const bins = [...new Set([FFMPEG, bundled].filter(Boolean))];
    fs.writeFileSync(inp, buffer);
    try {
        let last;
        for (const [fps, quality] of [[15, 60], [12, 45], [10, 30], [8, 20], [6, 8], [4, 1]]) {
            const vf = `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000`;
            const args = ['-y', '-v', 'error', '-t', '10', '-i', inp, '-an', '-vf', vf, '-c:v', 'libwebp', '-q:v', String(quality), '-loop', '0', out];
            let done = false;
            for (const bin of bins) {
                try { await run(bin, args, 90000); done = true; break; } catch (e) { last = e; }
            }
            if (!done) throw last;
            const sticker = addStickerInfo(fs.readFileSync(out));
            if (sticker.length <= maxBytes) return sticker;
        }
        throw new Error('STICKER_TOO_BIG');
    } finally { rm(inp, out); }
}

// يضيف اسم الحزمة والناشر (EXIF) إلى ملف WebP دون إعادة ضغطه
function addStickerInfo(webp) {
    const json = Buffer.from(JSON.stringify({ 'sticker-pack-id': crypto.randomUUID(), 'sticker-pack-name': PACK, 'sticker-pack-publisher': AUTHOR, emojis: [] }));
    const head = Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x41, 0x57, 7, 0, 0, 0, 0, 0, 0x16, 0, 0, 0]);
    head.writeUInt32LE(json.length, 14);
    const chunk = (name, data) => {
        const size = Buffer.alloc(4);
        size.writeUInt32LE(data.length);
        return Buffer.concat([Buffer.from(name), size, data, Buffer.alloc(data.length % 2)]);
    };
    let body = webp.subarray(12);
    if (body.toString('ascii', 0, 4) !== 'VP8X') body = Buffer.concat([chunk('VP8X', Buffer.from([0x10, 0, 0, 0, 0xFF, 1, 0, 0xFF, 1, 0])), body]);
    else body = Buffer.from(body);
    body[8] |= 0x08;
    return chunk('RIFF', Buffer.concat([Buffer.from('WEBP'), body, chunk('EXIF', Buffer.concat([head, json]))]));
}

async function cmdSticker(c, kind) {
    const t = getTarget(c, ANY_KINDS);
    if (!t) return c.reply(NEED_ANY);
    const isVideo = t.kind === 'videoMessage' || (t.kind === 'documentMessage' && /^video\//.test(t.node.mimetype || ''));
    if (isVideo && (t.node.seconds || 0) > 10) return c.reply('⚠️ الفيديو أطول من 10 ثوانٍ. اقصّه ثم أعد المحاولة.');
    const buf = await download(c, t);
    if (isVideo && kind === 'ملصق') return c.media({ sticker: await videoSticker(buf) });
    const type = kind === 'دائري' ? StickerTypes.CIRCLE : StickerTypes.DEFAULT;
    await c.media({ sticker: await makeSticker(buf, type) });
}

// يستبدل حقوق ملصق WebP (EXIF) دون إعادة ضغطه، فيبقى المتحرك متحركاً بنفس الجودة
function setStickerRights(webp, packName, stickerName, packId = crypto.randomUUID()) {
    const chunk = (name, data) => {
        const size = Buffer.alloc(4);
        size.writeUInt32LE(data.length);
        return Buffer.concat([Buffer.from(name), size, data, Buffer.alloc(data.length % 2)]);
    };
    const chunks = [];
    for (let i = 12; i + 8 <= webp.length;) {
        const name = webp.toString('ascii', i, i + 4), len = webp.readUInt32LE(i + 4);
        if (name !== 'EXIF') chunks.push({ name, data: Buffer.from(webp.subarray(i + 8, i + 8 + len)) });
        i += 8 + len + (len % 2);
    }
    if (chunks[0]?.name !== 'VP8X') chunks.unshift({ name: 'VP8X', data: Buffer.from([0x10, 0, 0, 0, 0xFF, 1, 0, 0xFF, 1, 0]) });
    chunks[0].data[0] |= 0x08;
    const json = Buffer.from(JSON.stringify({ 'sticker-pack-id': packId, 'sticker-pack-name': packName, 'sticker-pack-publisher': stickerName, emojis: [] }));
    const head = Buffer.from([0x49, 0x49, 0x2A, 0, 8, 0, 0, 0, 1, 0, 0x41, 0x57, 7, 0, 0, 0, 0, 0, 0x16, 0, 0, 0]);
    head.writeUInt32LE(json.length, 14);
    return chunk('RIFF', Buffer.concat([Buffer.from('WEBP'), ...chunks.map((x) => chunk(x.name, x.data)), chunk('EXIF', Buffer.concat([head, json]))]));
}

// قراءة ملفات ZIP الخاص بالحزمة (مخزّن أو مضغوط)
function unzipPack(zip) {
    const files = new Map();
    let end = zip.length - 22;
    while (end >= 0 && zip.readUInt32LE(end) !== 0x06054b50) end--;
    if (end < 0) throw new Error('BAD_ZIP');
    let p = zip.readUInt32LE(end + 16);
    for (let i = 0; i < zip.readUInt16LE(end + 10); i++) {
        const method = zip.readUInt16LE(p + 10), size = zip.readUInt32LE(p + 20), nameLen = zip.readUInt16LE(p + 28), local = zip.readUInt32LE(p + 42);
        const name = zip.toString('utf8', p + 46, p + 46 + nameLen);
        const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
        const raw = zip.subarray(start, start + size);
        files.set(name, method === 8 ? zlib.inflateRawSync(raw, { maxOutputLength: 5 * 1024 * 1024 }) : raw);
        p += 46 + nameLen + zip.readUInt16LE(p + 30) + zip.readUInt16LE(p + 32);
    }
    return files;
}

// تنزيل حزمة الملصقات من واتساب وفك تشفيرها
async function downloadPack(node) {
    const { buf } = await httpBuffer('https://mmg.whatsapp.net' + node.directPath);
    const keys = Buffer.from(crypto.hkdfSync('sha256', Buffer.from(node.mediaKey), Buffer.alloc(0), Buffer.from('WhatsApp Sticker Pack Keys'), 112));
    const decipher = crypto.createDecipheriv('aes-256-cbc', keys.subarray(16, 48), keys.subarray(0, 16));
    return unzipPack(Buffer.concat([decipher.update(buf.subarray(0, -10)), decipher.final()]));
}

async function cmdSteal(c) {
    const t = getTarget(c, ['stickerMessage', 'stickerPackMessage']);
    if (!t) return c.reply('📌 رد على ملصق أو حزمة بالأمر `.سرقه اسم_الحزمة اسم_الملصق`');
    // «.سرقه اسم_الحزمة اسم_الملصق» (وتُقبل مسافة بعد النقطة)
    const typed = c.trimmedBody.replace(/^\.\s*\S+\s*/, '').trim();
    const [, first = '', rest = ''] = typed.match(/^(\S*)\s*([\s\S]*)$/);
    const fallback = c.msg.pushName || String(c.sender || '').split('@')[0].split(':')[0];
    const packName = first || fallback;
    const stickerName = rest.trim() || packName;

    if (t.kind === 'stickerMessage') {
        const buf = await download(c, t);
        return c.media({ sticker: setStickerRights(buf, packName, stickerName) });
    }

    await c.reply('⏳ جاري تغيير حقوق الحزمة...');
    const files = await downloadPack(t.node);
    const packId = crypto.randomUUID();
    const items = (t.node.stickers || []).filter((s) => !s.isLottie && files.has(s.fileName));
    const stickers = items.map((s) => setStickerRights(files.get(s.fileName), packName, stickerName, packId));
    if (!stickers.length) return c.reply('❌ تعذر قراءة ملصقات هذه الحزمة.');
    const animated = items.some((s) => s.isAnimated);
    if (!(await sendNativePack(c, { title: packName, author: stickerName, description: `${packName} • ${stickerName}`, stickers, animated }))) {
        await c.reply('❌ تعذر إرسال الحزمة، حاول مرة أخرى.');
    }
}

async function cmdToImage(c) {
    const t = getTarget(c, ['stickerMessage']);
    if (!t) return c.reply('📌 رد على ملصق بالأمر `.لصورة`');
    const buf = await download(c, t);
    const sharp = await getSharp();
    let png;
    if (sharp) png = await sharp(buf).png().toBuffer();
    else png = await ffImage(buf, 'null');
    await c.media({ image: png, caption: t.node.isAnimated ? '🖼️ تم أخذ أول إطار من الملصق المتحرك.' : '🖼️ تم التحويل إلى صورة.' });
}

// ----- إيموجي
function firstEmoji(s) {
    const seg = new Intl.Segmenter('en', { granularity: 'grapheme' });
    for (const { segment } of seg.segment(s)) {
        if (/\p{Extended_Pictographic}|\p{Regional_Indicator}|[#*0-9]\uFE0F?\u20E3/u.test(segment)) return segment;
    }
    return null;
}
async function cmdEmoji(c) {
    const e = firstEmoji(c.args || '');
    if (!e) return c.reply('📌 اكتب إيموجي بعد الأمر، مثال: `.ايموجي 😎`');
    const cps = Array.from(e).map((ch) => ch.codePointAt(0).toString(16));
    const noFe0f = cps.filter((x) => x !== 'fe0f');
    const twe = (cps.includes('200d') ? cps : noFe0f).join('-');
    const urls = [
        `https://fonts.gstatic.com/s/e/notoemoji/latest/${cps.join('_')}/512.png`,
        `https://fonts.gstatic.com/s/e/notoemoji/latest/${noFe0f.join('_')}/512.png`,
        `https://cdn.jsdelivr.net/gh/twitter/twemoji@14.0.2/assets/72x72/${twe}.png`
    ];
    for (const u of urls) {
        try {
            const { buf, type } = await httpBuffer(u, 5 * 1024 * 1024);
            if (!type.startsWith('image/')) continue;
            return await c.media({ sticker: await makeSticker(buf, StickerTypes.FULL) });
        } catch (err) { /* جرّب المصدر التالي */ }
    }
    await c.reply('❌ لم أجد صورة لهذا الإيموجي.');
}

// ----- ملصق نصي
const TEXT_COLORS = {
    'احمر': '#ff3b3b', 'ازرق': '#3b82ff', 'اخضر': '#22c55e', 'اصفر': '#facc15', 'وردي': '#ff6ec7',
    'بنفسجي': '#a855f7', 'برتقالي': '#fb923c', 'اسود': '#000000', 'ابيض': '#ffffff', 'ذهبي': '#ffd700'
};
let fontPromise = null;
function ensureFont() {
    if (fontPromise) return fontPromise;
    fontPromise = (async () => {
        const dest = path.resolve('./bin/Cairo.ttf');
        if (fs.existsSync(dest)) return dest;
        const name = 'Cairo%5Bslnt%2Cwght%5D.ttf';
        for (const u of [
            `https://cdn.jsdelivr.net/gh/google/fonts@main/ofl/cairo/${name}`,
            `https://raw.githubusercontent.com/google/fonts/main/ofl/cairo/${name}`
        ]) {
            try {
                const { buf } = await httpBuffer(u, 10 * 1024 * 1024);
                if (buf.length > 10000) { fs.mkdirSync(path.dirname(dest), { recursive: true }); fs.writeFileSync(dest, buf); return dest; }
            } catch (e) {}
        }
        return null;
    })();
    return fontPromise;
}
const escXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export async function renderTextPng(text, color = '#ffffff') {
    const sharp = await getSharp();
    if (!sharp) throw new Error('NO_SHARP');
    const fontfile = await ensureFont();
    const mk = (clr) => sharp({
        text: {
            text: `<span foreground="${clr}">${escXml(text)}</span>`,
            rgba: true, width: 480, height: 480, align: 'centre',
            ...(fontfile ? { fontfile, font: 'Cairo' } : { font: 'sans' })
        }
    }).png().toBuffer();
    const shadowClr = color.toLowerCase() === '#000000' ? '#ffffff' : '#000000';
    const [main, shadow] = await Promise.all([mk(color), mk(shadowClr)]);
    const meta = await sharp(main).metadata();
    const left = Math.max(0, Math.min(506 - meta.width, Math.round((512 - meta.width) / 2)));
    const top = Math.max(0, Math.min(506 - meta.height, Math.round((512 - meta.height) / 2)));
    return await sharp({ create: { width: 512, height: 512, channels: 4, background: { r: 0, g: 0, b: 0, alpha: 0 } } })
        .composite([{ input: shadow, left: left + 3, top: top + 3 }, { input: main, left, top }])
        .png().toBuffer();
}

async function cmdText(c) {
    let txt = c.args;
    if (!txt) txt = quotedText(c);
    if (!txt) return c.reply('📌 اكتب النص بعد الأمر، مثال: `.كتابة اهلا` أو `.كتابة احمر اهلا`');
    let color = '#ffffff';
    const first = norm(txt.split(/\s+/)[0]);
    const colorKey = Object.keys(TEXT_COLORS).find((k) => norm(k) === first);
    if (colorKey && txt.split(/\s+/).length > 1) { color = TEXT_COLORS[colorKey]; txt = txt.split(/\s+/).slice(1).join(' '); }
    if (txt.length > 120) return c.reply('⚠️ النص طويل (الحد 120 حرفاً).');
    let png;
    try { png = await renderTextPng(txt, color); } catch (e) {
        return c.reply('❌ تعذر رسم النص: مكتبة sharp غير متوفرة. أضفها في package.json ثم أعد النشر.');
    }
    await c.media({ sticker: await makeSticker(png, StickerTypes.FULL) });
}

// ----- حزمة ملصقات واتساب الأصلية (بطاقة «عرض مجموعة الملصقات»)
const PACK_BUSY = new Set();

// هل نسخة Baileys المثبّتة تعرف رسالة حزمة الملصقات (stickerPackMessage) في بروتوكول واتساب؟
function nativePackSupported() {
    try {
        const proto = BaileysNs.proto || BaileysNs.default?.proto;
        return !!proto?.Message?.prototype && ('stickerPackMessage' in proto.Message.prototype);
    } catch (e) { return false; }
}

// --- أدوات بناء الحزمة (ملف ZIP بدون ضغط + تشفير واتساب) بدون أي مكتبة إضافية
const CRC_TABLE = (() => {
    const t = new Uint32Array(256);
    for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1); t[n] = c >>> 0; }
    return t;
})();
function crc32(buf) {
    let c = 0xFFFFFFFF;
    for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xFF] ^ (c >>> 8);
    return (c ^ 0xFFFFFFFF) >>> 0;
}
function zipStore(files) {
    const parts = [], central = [];
    let offset = 0;
    for (const f of files) {
        const name = Buffer.from(f.name, 'utf8');
        const crc = crc32(f.data), len = f.data.length;
        const local = Buffer.alloc(30);
        local.writeUInt32LE(0x04034b50, 0); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x0800, 6); local.writeUInt16LE(0, 8);
        local.writeUInt16LE(0, 10); local.writeUInt16LE(0x21, 12);
        local.writeUInt32LE(crc, 14); local.writeUInt32LE(len, 18); local.writeUInt32LE(len, 22);
        local.writeUInt16LE(name.length, 26); local.writeUInt16LE(0, 28);
        parts.push(local, name, f.data);
        const cen = Buffer.alloc(46);
        cen.writeUInt32LE(0x02014b50, 0); cen.writeUInt16LE(20, 4); cen.writeUInt16LE(20, 6); cen.writeUInt16LE(0x0800, 8); cen.writeUInt16LE(0, 10);
        cen.writeUInt16LE(0, 12); cen.writeUInt16LE(0x21, 14);
        cen.writeUInt32LE(crc, 16); cen.writeUInt32LE(len, 20); cen.writeUInt32LE(len, 24);
        cen.writeUInt16LE(name.length, 28); cen.writeUInt32LE(offset, 42);
        central.push(cen, name);
        offset += 30 + name.length + len;
    }
    const cd = Buffer.concat(central);
    const end = Buffer.alloc(22);
    end.writeUInt32LE(0x06054b50, 0); end.writeUInt16LE(files.length, 8); end.writeUInt16LE(files.length, 10);
    end.writeUInt32LE(cd.length, 12); end.writeUInt32LE(offset, 16);
    return Buffer.concat([...parts, cd, end]);
}

// تشفير وسائط واتساب: AES-256-CBC + HMAC (المفاتيح من HKDF حسب نوع الوسائط)
function waEncrypt(plain, mediaKey, info) {
    const exp = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(0), Buffer.from(info), 112));
    const iv = exp.subarray(0, 16), key = exp.subarray(16, 48), macKey = exp.subarray(48, 80);
    const cipher = crypto.createCipheriv('aes-256-cbc', key, iv);
    const enc = Buffer.concat([cipher.update(plain), cipher.final()]);
    const mac = crypto.createHmac('sha256', macKey).update(iv).update(enc).digest().subarray(0, 10);
    return Buffer.concat([enc, mac]);
}
const sha256 = (b) => crypto.createHash('sha256').update(b).digest();

// Baileys لا يعرّف نوعَي الرفع الخاصين بالحزمة، فنسجّلهما مرة واحدة
function registerPackMedia() {
    for (const ns of [BaileysNs, BaileysNs.default]) {
        try {
            if (ns?.MEDIA_PATH_MAP) {
                ns.MEDIA_PATH_MAP['sticker-pack'] ??= '/mms/sticker-pack';
                ns.MEDIA_PATH_MAP['thumbnail-sticker-pack'] ??= '/mms/thumbnail-sticker-pack';
            }
            if (ns?.MEDIA_HKDF_KEY_MAPPING) {
                ns.MEDIA_HKDF_KEY_MAPPING['sticker-pack'] ??= 'Sticker Pack';
                ns.MEDIA_HKDF_KEY_MAPPING['thumbnail-sticker-pack'] ??= 'Sticker Pack Thumbnail';
            }
        } catch (e) { /* تجاهل */ }
    }
}

// رفع ملف مشفّر إلى خوادم واتساب ويعيد { directPath }
async function uploadPackBlob(sock, encBuf, mediaType, mmsPath) {
    const encSha = sha256(encBuf);
    const file = path.join(TMP, `pk_${uid()}.enc`);
    fs.writeFileSync(file, encBuf);
    try {
        registerPackMedia();
        try {
            const r = await sock.waUploadToServer(file, { fileEncSha256B64: encSha.toString('base64'), mediaType, timeoutMs: 180000 });
            if (r?.directPath) return { directPath: r.directPath, encSha };
        } catch (e) { logErr('رفع-حزمة', e); }
        // احتياط: رفع مباشر بنفس طريقة Baileys
        if (typeof sock.refreshMediaConn === 'function') {
            const conn = await sock.refreshMediaConn(false);
            const token = encSha.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
            for (const { hostname } of (conn?.hosts || [])) {
                try {
                    const res = await fetch(`https://${hostname}${mmsPath}/${token}?auth=${encodeURIComponent(conn.auth)}&token=${token}`, {
                        method: 'POST', body: encBuf, signal: AbortSignal.timeout(180000),
                        headers: { 'Content-Type': 'application/octet-stream', Origin: 'https://web.whatsapp.com' }
                    });
                    const j = await res.json();
                    if (j?.direct_path) return { directPath: j.direct_path, encSha };
                } catch (e) { logErr('رفع-حزمة-مباشر', e); }
            }
        }
        throw new Error('PACK_UPLOAD_FAILED');
    } finally { rm(file); }
}

// صورة مصغّرة 2×2 لأول 4 ملصقات (هي التي تظهر في بطاقة الحزمة)
async function packThumb(stickers) {
    const sharp = await getSharp();
    if (!sharp) return null;
    const S = 252, G = 6, T = (S - 3 * G) / 2;
    const pos = [[G, G], [2 * G + T, G], [G, 2 * G + T], [2 * G + T, 2 * G + T]];
    const tiles = [];
    for (const b of stickers.slice(0, 4)) {
        try { tiles.push(await sharp(b).resize(T, T, { fit: 'contain', background: { r: 255, g: 255, b: 255, alpha: 1 } }).flatten({ background: '#ffffff' }).png().toBuffer()); } catch (e) { /* تجاهل */ }
    }
    if (!tiles.length) return null;
    return await sharp({ create: { width: S, height: S, channels: 3, background: '#ffffff' } })
        .composite(tiles.map((input, i) => ({ input, left: pos[i][0], top: pos[i][1] })))
        .jpeg({ quality: 85 }).toBuffer();
}

// يبني رسالة الحزمة: ZIP فيه كل الملصقات + أيقونة الحزمة، مشفّراً ومرفوعاً، ثم بياناته
async function buildPackMessage(sock, { title, author, description, stickers, animated = false }) {
    const sharp = await getSharp();
    const packId = crypto.randomUUID();
    const entries = stickers.map((b, i) => ({ buf: b, fileName: `${String(i).padStart(2, '0')}_${sha256(b).toString('base64url')}.webp` }));
    const trayName = `${packId}.png`;
    const tray = sharp
        ? await sharp(stickers[0]).resize(252, 252, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer()
        : stickers[0];
    const zip = zipStore([...entries.map((e) => ({ name: e.fileName, data: e.buf })), { name: trayName, data: tray }]);
    const mediaKey = crypto.randomBytes(32);

    const up = await uploadPackBlob(sock, waEncrypt(zip, mediaKey, 'WhatsApp Sticker Pack Keys'), 'sticker-pack', '/mms/sticker-pack');
    const msg = {
        stickerPackId: packId,
        name: title,
        publisher: author || AUTHOR,
        packDescription: description || `${title} • ${AUTHOR}`,
        stickers: entries.map((e) => ({ fileName: e.fileName, isAnimated: !!animated, isLottie: false, emojis: ['🍷'], accessibilityLabel: '', mimetype: 'image/webp' })),
        fileLength: zip.length,
        fileSha256: sha256(zip),
        fileEncSha256: up.encSha,
        mediaKey,
        directPath: up.directPath,
        mediaKeyTimestamp: Math.floor(Date.now() / 1000),
        trayIconFileName: trayName,
        stickerPackSize: entries.reduce((n, e) => n + e.buf.length, 0),
        stickerPackOrigin: 1   // THIRD_PARTY
    };

    // الصورة المصغّرة (لا نوقف الإرسال إن فشلت)
    try {
        const thumb = await packThumb(stickers);
        if (thumb) {
            const tUp = await uploadPackBlob(sock, waEncrypt(thumb, mediaKey, 'WhatsApp Sticker Pack Thumbnail Keys'), 'thumbnail-sticker-pack', '/mms/thumbnail-sticker-pack');
            Object.assign(msg, { thumbnailDirectPath: tUp.directPath, thumbnailSha256: sha256(thumb), thumbnailEncSha256: tUp.encSha, thumbnailHeight: 252, thumbnailWidth: 252 });
        }
    } catch (e) { logErr('حزمة-مصغرة', e); }
    return msg;
}

// يرسل حزمة واتساب الأصلية (بطاقة «عرض مجموعة الملصقات»)؛ يعيد false إذا لم يمكن ذلك فتُرسل الملصقات واحداً واحداً
async function sendNativePack(c, { title, author, description, stickers, animated = false }) {
    if (!nativePackSupported()) { console.error('[حزمة-أصلية] نسخة Baileys المثبّتة لا تدعم stickerPackMessage، حدّث المكتبة في package.json'); return false; }
    try {
        const msg = await buildPackMessage(c.sock, { title, author, description, stickers, animated });
        const gen = BaileysNs.generateWAMessageFromContent || BaileysNs.default?.generateWAMessageFromContent;
        let full;
        try { full = gen(c.from, { stickerPackMessage: msg }, { userJid: c.sock.user?.id, quoted: c.msg }); }
        catch (e) { full = gen(c.from, { stickerPackMessage: msg }, { userJid: c.sock.user?.id }); }
        await c.sock.relayMessage(c.from, full.message, { messageId: full.key.id });
        return true;
    } catch (e) { logErr('حزمة-أصلية', e); }
    // احتياط: إن كانت نسخة Baileys تدعم stickerPack مباشرة
    try {
        await c.sock.sendMessage(c.from, {
            stickerPack: {
                name: title, publisher: author || AUTHOR, description: description || `${title} • ${AUTHOR}`, cover: stickers[0],
                stickers: stickers.map((b) => ({ sticker: b, data: b, emojis: ['🍷'], isAnimated: !!animated }))
            }
        }, { quoted: c.msg });
        return true;
    } catch (e) { logErr('حزمة-أصلية-احتياط', e); return false; }
}

// ----- .باك : تحويل صور كثيرة دفعة واحدة إلى حزمة ملصقات واتساب جاهزة
const PACK_MIN = 3, PACK_MAX = 30;                 // حدود واتساب للحزمة الواحدة
const PACK_SESSIONS = new Map();                   // محادثة|مرسل -> جلسة جمع الصور
const PACK_IDLE = 10 * 60 * 1000;                  // تنتهي الجلسة المفتوحة بعد 10 دقائق بلا صور
const PACK_ALBUM_WAIT = 12 * 1000;                 // وضع الألبوم: التجهيز تلقائياً بعد آخر صورة
const BAK_MIN = 1;                                 // .باك يقبل أي عدد من 1 إلى 30
const BAK_MAX_BYTES = 100 * 1024;                  // حد حجم الملصق الثابت في واتساب
const BAK_EARLY = new Map();                       // صور ألبوم وصلت قبل رسالة «.باك»
const albumIdOf = (msg) => msg.message?.messageContextInfo?.messageAssociation?.parentMessageKey?.id
    || msg.message?.associatedChildMessage?.message?.messageContextInfo?.messageAssociation?.parentMessageKey?.id;
const bakImage = (m) => unwrap(unwrap(m)?.associatedChildMessage?.message || m);
const withTimeout = (p, ms) => { let t; return Promise.race([p, new Promise((_, no) => { t = setTimeout(() => no(new Error('TIMEOUT')), ms); })]).finally(() => clearTimeout(t)); };
const packKey = (from, sender) => `${from}|${sender}`;
const packSenderOf = (sock, msg) => (msg.key.fromMe ? ((sock.user?.id || '').split(':')[0] + '@s.whatsapp.net') : (msg.key.participant || msg.key.remoteJid));

function packTouch(s) {
    clearTimeout(s.idleTimer); clearTimeout(s.albumTimer);
    s.idleTimer = setTimeout(() => { if (!s.done) { s.done = true; PACK_SESSIONS.delete(s.key); } }, PACK_IDLE);
    if (s.album && s.count >= BAK_MIN) s.albumTimer = setTimeout(() => { finishPack(s, s.c).catch(() => {}); }, PACK_ALBUM_WAIT);
}
function packQueue(s, sock, msg, container) {
    if (s.done || s.count >= PACK_MAX) return false;
    s.count++;
    packTouch(s);
    s.chain = s.chain.then(async () => {
        try {
            const get = () => withTimeout(downloadMediaMessage({ key: msg.key, message: container }, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage }), 60000);
            const buf = await get().catch(get);   // محاولة ثانية إذا فشل التنزيل أو علق
            let st;
            for (const quality of [70, 45, 25, 10]) {
                st = await withTimeout(makeSticker(buf, StickerTypes.FULL, { pack: s.name, author: AUTHOR, quality }), 60000);
                if (st.length <= BAK_MAX_BYTES) break;
            }
            s.stickers.push(st);
            try { await sock.sendMessage(msg.key.remoteJid, { react: { text: '✅', key: msg.key } }); } catch (e) {}
        } catch (e) { s.count--; logErr('باك-صورة', e); }
    });
    if (s.count >= PACK_MAX) s.chain.then(() => finishPack(s, s.c)).catch(() => {});
    return true;
}
// يُستدعى لكل رسالة واردة: يجمع الصور المرسلة أثناء وجود جلسة «.باك» مفتوحة
export function collectPackImages(sock, messages) {
    for (const msg of messages || []) {
        const album = msg?.message && albumIdOf(msg);
        if (!album || !bakImage(msg.message)?.imageMessage) continue;
        const list = BAK_EARLY.get(album) || [];
        if (!list.length) setTimeout(() => BAK_EARLY.delete(album), 2 * 60 * 1000).unref?.();
        if (list.length < PACK_MAX) BAK_EARLY.set(album, [...list, msg]);
    }
    if (!PACK_SESSIONS.size) return;
    for (const msg of messages || []) {
        try {
            if (!msg?.message || !msg.key?.remoteJid) continue;
            const id = String(msg.key.id || '');
            if (msg.key.fromMe && (id.startsWith('BAE5') || id.startsWith('3EB0'))) continue;   // رسائل البوت نفسه
            const own = bakImage(msg.message);
            if (!own?.imageMessage) continue;
            if (String(own.imageMessage.caption || '').trim().startsWith('.')) continue;          // الصورة المرفقة بأمر يعالجها الأمر نفسه
            const s = PACK_SESSIONS.get(packKey(msg.key.remoteJid, packSenderOf(sock, msg)));
            if (!s || s.seen.has(id)) continue;
            s.seen.add(id);
            packQueue(s, sock, msg, own);
        } catch (e) { /* تجاهل */ }
    }
}
async function finishPack(s, c) {
    if (s.done || s.finishing) return;
    s.finishing = true;
    clearTimeout(s.albumTimer);
    try {
        await s.chain;
        if (s.stickers.length < BAK_MIN) {
            return await c.reply(`⚠️ الحزمة تحتاج ${BAK_MIN} صور على الأقل (وصلني ${s.stickers.length}). أرسل المزيد ثم اكتب \`.باك تم\``);
        }
        if (PACK_BUSY.has(c.from)) return await c.reply('⏳ توجد حزمة قيد الإرسال في هذه المحادثة، انتظر حتى تنتهي.');
        s.done = true; clearTimeout(s.idleTimer); PACK_SESSIONS.delete(s.key);
        PACK_BUSY.add(c.from);
        try {
            const stickers = s.stickers;
            await c.reply(`╭━━━〔 📦 〕━━━╮\n『 ${s.name} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n〔 ✅ 〕 تم تجهيز ${stickers.length} ملصق\n〔 📤 〕 جاري إرسال الحزمة...`).catch((e) => logErr('باك-رد', e));
            for (let i = 0; i < 3; i++) {   // حزمة دائماً: لا نرسل ملصقات منفردة
                if (await sendNativePack(c, { title: s.name, author: AUTHOR, animated: false, stickers })) return;
                await sleep(3000);
            }
            await c.reply('❌ تعذر إرسال الحزمة، حاول مرة أخرى.');
        } finally { PACK_BUSY.delete(c.from); }
    } finally { s.finishing = false; }
}
async function cmdPackImages(c) {
    const key = packKey(c.from, c.sender);
    const arg = c.args.trim();
    const w = norm(arg.toLowerCase());
    let s = PACK_SESSIONS.get(key);
    if (['تم', 'انهاء', 'ارسال', 'done', 'finish'].includes(w)) {
        if (!s) return c.reply('📌 لا توجد جلسة حزمة مفتوحة. ابدأ بـ `.باك اسم_الحزمة` ثم أرسل صورك.');
        return finishPack(s, c);
    }
    if (['الغاء', 'cancel'].includes(w)) {
        if (!s) return c.reply('📌 لا توجد جلسة حزمة مفتوحة.');
        s.done = true; clearTimeout(s.idleTimer); clearTimeout(s.albumTimer); PACK_SESSIONS.delete(key);
        return c.reply('🗑️ تم إلغاء الحزمة.');
    }
    const own = bakImage(c.msg.message);
    const t = own?.imageMessage ? { container: own } : getTarget(c, ['imageMessage']);                       // صورة مرفقة بالأمر أو رد على صورة
    const attached = !!own?.imageMessage;          // صورة مرفقة بالأمر نفسه = وضع الألبوم
    if (!s) {
        s = { key, name: (arg || PACK).slice(0, 60), stickers: [], seen: new Set(), count: 0, chain: Promise.resolve(), done: false, finishing: false, album: attached, c };
        PACK_SESSIONS.set(key, s);
        packTouch(s);
        if (attached) await c.reply(`📥 جاري استلام الصور لحزمة (${s.name})...\nسأجهّز الحزمة تلقائياً بعد وصول آخر صورة، أو اكتب \`.باك تم\` (الحد الأقصى ${PACK_MAX} صورة).`).catch((e) => logErr('باك-رد', e));
        else await c.reply(`╭━━━〔 📦 〕━━━╮\n『 ${s.name} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n〔 📥 〕 أرسل الآن صورك (من ${BAK_MIN} إلى ${PACK_MAX} صورة)\n〔 ✅ 〕 ثم اكتب \`.باك تم\` لإنشاء الحزمة\n〔 ❌ 〕 للإلغاء: \`.باك الغاء\``).catch((e) => logErr('باك-رد', e));
    } else if (!t) {
        return c.reply(`📥 جلسة الحزمة (${s.name}) مفتوحة: وصلني ${s.count} صورة.\nأرسل المزيد (حتى ${PACK_MAX}) ثم اكتب \`.باك تم\` أو \`.باك الغاء\`.`);
    }
    if (t) {
        const id = String(c.msg.key.id || '');
        if (!s.seen.has(id)) { s.seen.add(id); if (!packQueue(s, c.sock, c.msg, t.container)) await c.reply(`⚠️ وصلت الحد الأقصى ${PACK_MAX} صورة.`); }
    }
    for (const m of BAK_EARLY.get(albumIdOf(c.msg)) || []) {
        const id = String(m.key.id || '');
        if (m.key.remoteJid !== c.from || packSenderOf(c.sock, m) !== c.sender || s.seen.has(id)) continue;
        s.seen.add(id);
        packQueue(s, c.sock, m, bakImage(m.message));
    }
}

// ----- .حزمة <اسم الشخصية> : يجلب حزمة ملصقات جاهزة (حتى 30) من الإنترنت ويرسلها كحزمة واتساب أصلية
const CHAR_PACK_SIZE = 30;
const STICKERLY_UA = 'androidapp.stickerly/1.17.0 (Pixel 7; U; Android 33; ar-SA; SA;)';

// المصدر الأول: Sticker.ly (حزم ملصقات جاهزة بصيغة واتساب webp)
async function stickerlySearch(keyword) {
    const res = await http('https://api.sticker.ly/v4/stickerPack/smartSearch', {
        method: 'POST', timeout: 25000,
        headers: { 'User-Agent': STICKERLY_UA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword, enabledKeywordSearch: true, filter: { extendSearchResult: false, onlyAnimated: false, onlyStatic: true } })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const j = await res.json();
    return (j?.result?.stickerPacks || []).filter((p) => p && !p.isAnimated && p.resourceUrlPrefix && Array.isArray(p.resourceFiles) && p.resourceFiles.length);
}
const isWebp = (b) => b && b.length > 12 && b.toString('ascii', 0, 4) === 'RIFF' && b.toString('ascii', 8, 12) === 'WEBP';

// تنزيل مجموعة روابط بالتوازي (بحد أقصى 6 معاً) مع تجاهل الفاشل
async function mapLimit(items, limit, fn) {
    const out = new Array(items.length);
    let i = 0;
    await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => {
        while (i < items.length) { const k = i++; try { out[k] = await fn(items[k], k); } catch (e) { out[k] = null; } }
    }));
    return out;
}

async function charPackFromStickerly(keywords) {
    const seenPacks = new Set(), packs = [];
    for (const kw of keywords) {
        try {
            for (const p of await stickerlySearch(kw)) { if (!seenPacks.has(p.packId)) { seenPacks.add(p.packId); packs.push(p); } }
        } catch (e) { logErr('حزمة-stickerly', e); }
        if (packs.length >= 6) break;
    }
    // نبقي الحزم المطابقة لاسم الشخصية فقط، وإن لم توجد حزمة مطابقة نترك المصدر التالي يتولى الأمر
    const toks = keywords.flatMap((k) => k.toLowerCase().split(/\s+/)).filter((t) => t.length >= 3 && !/[\u0600-\u06FF]/.test(t));
    if (toks.length) {
        const rel = packs.filter((p) => { const hay = `${p.name || ''} ${p.authorName || ''} ${(p.tags || []).join(' ')}`.toLowerCase(); return toks.some((t) => hay.includes(t)); });
        packs.length = 0; packs.push(...rel);
    }
    if (!packs.length) return [];
    // الأفضل أولاً: الحزم الكاملة (30) ثم الأكثر مشاهدة/تصديراً
    packs.sort((a, b) => (Math.min(b.resourceFiles.length, CHAR_PACK_SIZE) - Math.min(a.resourceFiles.length, CHAR_PACK_SIZE)) || ((b.exportCount || b.viewCount || 0) - (a.exportCount || a.viewCount || 0)));
    const urls = [], seen = new Set();
    for (const p of packs.slice(0, 4)) {
        for (const f of p.resourceFiles) {
            const u = p.resourceUrlPrefix + f;
            if (!seen.has(u)) { seen.add(u); urls.push(u); }
        }
        if (urls.length >= CHAR_PACK_SIZE + 6) break;     // زيادة بسيطة تعوّض الملفات التالفة
    }
    const got = await mapLimit(urls.slice(0, CHAR_PACK_SIZE + 6), 6, async (u) => {
        const { buf } = await httpBuffer(u, 400 * 1024, { timeout: 30000 });
        return isWebp(buf) ? buf : null;
    });
    return got.filter(Boolean).slice(0, CHAR_PACK_SIZE);
}

// ---- مصادر الصور (Pinterest ثم Bing): تنقية الجودة ثم تحويلها إلى ملصقات مربعة
const hashOf = async (sharp, buf) => {   // بصمة صغيرة لتجاهل الصور المكررة
    const px = await sharp(buf).resize(8, 8, { fit: 'fill' }).greyscale().raw().toBuffer();
    const avg = px.reduce((a, b) => a + b, 0) / px.length;
    return Array.from(px, (v) => (v >= avg ? 1 : 0));
};
async function imagesToStickers(urls, title, { minSide = 300 } = {}) {
    const sharp = await getSharp();
    if (!sharp) return [];
    const out = [], hashes = [];
    for (let i = 0; i < urls.length && out.length < CHAR_PACK_SIZE; i += 8) {
        const got = await mapLimit(urls.slice(i, i + 8), 8, async (u) => {
            const { buf, type } = await httpBuffer(u, 8 * 1024 * 1024, { timeout: 15000, headers: { Referer: new URL(u).origin + '/' } });
            if (type && !/^image\//.test(type)) return null;
            const meta = await sharp(buf).metadata();                       // يفشل مع الصور التالفة فتُتجاهل
            if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < minSide) return null;   // صغيرة/ضعيفة
            const ratio = meta.width / meta.height;
            if (ratio > 2.2 || ratio < 0.45) return null;                   // بانر أو شريط طويل
            const square = await sharp(buf).rotate().resize(512, 512, { fit: 'cover', position: 'attention' }).png().toBuffer();
            return { square, h: await hashOf(sharp, square) };
        });
        for (const g of got) {
            if (!g || out.length >= CHAR_PACK_SIZE) continue;
            if (hashes.some((h) => h.reduce((n, v, k) => n + (v !== g.h[k] ? 1 : 0), 0) <= 5)) continue;   // مكررة
            try { out.push(await makeSticker(g.square, StickerTypes.FULL, { pack: title, author: AUTHOR, quality: 80 })); hashes.push(g.h); } catch (e) { /* تجاهل */ }
        }
    }
    return out;
}
const IMG_QUERIES = (kw) => [`${kw} pfp`, `${kw} aesthetic`, `${kw} icons`, kw];   // صور واضحة ومربعة غالباً

// المصدر الاحتياطي: صور Pinterest عالية الجودة
async function charPackFromPinterest(keywords, title) {
    const urls = [], seen = new Set();
    const add = (u) => { if (u && !seen.has(u)) { seen.add(u); urls.push(u); } };
    for (const kw of keywords) {
        for (const q of IMG_QUERIES(kw)) {
            try {
                const data = JSON.stringify({ options: { isPrefetch: false, query: q, scope: 'pins', no_fetch_context_on_resource: false }, context: {} });
                const src = `/search/pins/?q=${encodeURIComponent(q)}&rs=typed`;
                const j = await httpJson(`https://www.pinterest.com/resource/BaseSearchResource/get/?source_url=${encodeURIComponent(src)}&data=${encodeURIComponent(data)}`, {
                    timeout: 25000,
                    headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Pinterest-Source-Url': src, 'X-Pinterest-AppState': 'active' }
                });
                for (const r of (j?.resource_response?.data?.results || [])) add(r?.images?.orig?.url || r?.images?.['736x']?.url);
            } catch (e) {
                logErr('حزمة-pinterest', e);
                // بديل: قراءة روابط الصور من صفحة البحث نفسها
                try {
                    const html = await (await http(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q)}`, { timeout: 25000, headers: { 'Accept-Language': 'en-US,en;q=0.9' } })).text();
                    for (const m of html.matchAll(/https:\/\/i\.pinimg\.com\/(?:236x|474x|564x|736x|originals)\/[0-9a-f/]+\.(?:jpg|png|webp)/g)) add(m[0].replace(/\/(236x|474x|564x)\//, '/736x/'));
                } catch (e2) { logErr('حزمة-pinterest-صفحة', e2); }
            }
            if (urls.length >= CHAR_PACK_SIZE * 3) break;
        }
        if (urls.length >= CHAR_PACK_SIZE * 3) break;
    }
    return urls.length ? await imagesToStickers(urls, title) : [];
}

// المصدر الأخير: صور Bing بجودة كبيرة فقط
async function charPackFromBing(keywords, title) {
    const urls = [], seen = new Set();
    for (const kw of keywords) {
        for (const q of IMG_QUERIES(kw)) {
            try {
                const res = await http(`https://www.bing.com/images/async?q=${encodeURIComponent(q)}&first=0&count=50&mmasync=1&adlt=off&qft=${encodeURIComponent('+filterui:imagesize-large+filterui:photo-photo')}`, { timeout: 25000, headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                const html = await res.text();
                for (const m of html.matchAll(/murl&quot;:&quot;(https?:[^&]+?)&quot;/g)) {
                    const u = m[1].replace(/&amp;/g, '&');
                    if (/\.(jpe?g|png|webp)(\?|$)/i.test(u) && !seen.has(u)) { seen.add(u); urls.push(u); }
                }
            } catch (e) { logErr('حزمة-bing', e); }
            if (urls.length >= CHAR_PACK_SIZE * 3) break;
        }
        if (urls.length >= CHAR_PACK_SIZE * 3) break;
    }
    return urls.length ? await imagesToStickers(urls, title) : [];
}

// المصدر الاختياري: حزم تليجرام (يحتاج متغير TELEGRAM_BOT_TOKEN من @BotFather وهو مجاني)
async function charPackFromTelegram(keywords, title) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    if (!token) return [];
    const names = [];
    for (const kw of keywords) {
        for (const u of [`https://www.bing.com/search?q=${encodeURIComponent(kw + ' telegram stickers addstickers')}`, `https://html.duckduckgo.com/html/?q=${encodeURIComponent(kw + ' telegram stickers t.me/addstickers')}`]) {
            try {
                const res = await http(u, { timeout: 25000 });
                let html = await res.text();
                try { html += ' ' + decodeURIComponent(html); } catch (e) { /* تجاهل */ }
                for (const m of html.matchAll(/t\.me\/addstickers\/([A-Za-z0-9_]{3,64})/g)) if (!names.includes(m[1])) names.push(m[1]);
            } catch (e) { logErr('حزمة-تليجرام-بحث', e); }
        }
    }
    const api = (m, q) => httpJson(`https://api.telegram.org/bot${token}/${m}?${q}`, { timeout: 25000 });
    const files = [];
    for (const n of names.slice(0, 6)) {
        try {
            const set = (await api('getStickerSet', 'name=' + encodeURIComponent(n))).result;
            for (const s of (set?.stickers || [])) if (!s.is_animated && !s.is_video) files.push(s.file_id);
        } catch (e) { logErr('حزمة-تليجرام-حزمة', e); }
        if (files.length >= CHAR_PACK_SIZE + 6) break;
    }
    if (!files.length) return [];
    const got = await mapLimit(files.slice(0, CHAR_PACK_SIZE + 6), 4, async (id) => {
        const fp = (await api('getFile', 'file_id=' + encodeURIComponent(id))).result?.file_path;
        const { buf } = await httpBuffer(`https://api.telegram.org/file/bot${token}/${fp}`, 2 * 1024 * 1024, { timeout: 30000 });
        return await makeSticker(buf, StickerTypes.FULL, { pack: title, author: AUTHOR, quality: 70 });
    });
    return got.filter(Boolean).slice(0, CHAR_PACK_SIZE);
}

async function cmdCharPack(c) {
    const name = c.args.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return c.reply('📌 اكتب اسم الشخصية بعد الأمر.\nمثال: `.حزمة ايرين` أو `.حزمة Eren Yeager`');
    if (PACK_BUSY.has(c.from)) return c.reply('⏳ توجد حزمة قيد الإرسال في هذه المحادثة، انتظر حتى تنتهي.');
    PACK_BUSY.add(c.from);
    try {
        await c.reply(`╭━━━〔 📦 〕━━━╮\n『 ${name} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n〔 🔎 〕 جاري البحث عن ملصقات الشخصية وتجهيز الحزمة...`);
        // الأسماء العربية تُترجم للإنجليزية لأن مواقع الملصقات تبحث بالإنجليزية غالباً
        const keywords = [name];
        if (/[\u0600-\u06FF]/.test(name)) {
            try { const en = (await gtranslate(name, 'en')).text.trim(); if (en && en.toLowerCase() !== name.toLowerCase()) keywords.unshift(en); } catch (e) { /* نكمل بالاسم الأصلي */ }
        }
        const title = (keywords[0] || name).slice(0, 60);
        // نجرب المصادر بالترتيب: أول مصدر يعطي 20 ملصقاً أو أكثر نعتمده، وإلا نحتفظ بأفضل نتيجة
        const SOURCES = [
            ['Sticker.ly', () => charPackFromStickerly(keywords)],
            ['Telegram', () => charPackFromTelegram(keywords, title)],
            ['Pinterest', () => charPackFromPinterest(keywords, title)],
            ['Bing', () => charPackFromBing(keywords, title)]
        ];
        let stickers = [];
        for (const [label, fn] of SOURCES) {
            let r = [];
            try { r = await fn(); } catch (e) { logErr('حزمة-' + label, e); }
            console.error(`[حزمة] المصدر ${label}: ${r.length} ملصق للبحث (${keywords.join(' | ')})`);
            if (r.length > stickers.length) stickers = r;
            if (stickers.length >= 20) break;
        }
        if (stickers.length < PACK_MIN) return await c.reply(`❌ لم أجد ملصقات كافية للشخصية (${name}). جرّب كتابة الاسم بالإنجليزية أو اسماً آخر.`);
        await c.reply(`〔 ✅ 〕 تم تجهيز ${stickers.length} ملصق\n〔 📤 〕 جاري إرسال الحزمة...`);
        if (await sendNativePack(c, { title, author: AUTHOR, animated: false, stickers })) return;
        let sent = 0;
        for (const st of stickers) {
            try { await c.sock.sendMessage(c.from, { sticker: st }); sent++; } catch (e) { logErr('إرسال-ملصق', e); }
            await sleep(700);
        }
        if (!sent) return await c.reply('❌ تعذر إرسال الحزمة، حاول مرة أخرى.');
        await c.reply(`✅ تم إرسال ${sent} ملصق من حزمة (${title}).`);
    } finally { PACK_BUSY.delete(c.from); }
}

// ----- .حزمة_متحركة <اسم أو تصنيف> : حزمة واتساب أصلية من ملصقات متحركة (Animated WebP)
const ANIM_MAX_BYTES = 500 * 1024;   // حد واتساب للملصق المتحرك
const ANIM_CATEGORIES = { 'انمي': 'anime', 'ميم': 'meme', 'ميمز': 'meme', 'شخصيات': 'cartoon', 'ايموجي': 'emoji' };

// يقرأ بنية ملف WebP: الأبعاد ومدد الإطارات
function webpInfo(b) {
    const info = { width: 0, height: 0, delays: [] };
    if (!isWebp(b)) return info;
    for (let o = 12; o + 8 <= b.length;) {
        const id = b.toString('ascii', o, o + 4), size = b.readUInt32LE(o + 4), d = o + 8;
        if (d + size > b.length) return { width: 0, height: 0, delays: [] };   // ملف مبتور
        if (id === 'VP8X') { info.width = b.readUIntLE(d + 4, 3) + 1; info.height = b.readUIntLE(d + 7, 3) + 1; }
        if (id === 'ANMF') info.delays.push(b.readUIntLE(d + 12, 3));
        o = d + size + (size % 2);
    }
    return info;
}
function isValidAnimSticker(b) {
    const { width, height, delays } = webpInfo(b);
    return width === 512 && height === 512 && b.length <= ANIM_MAX_BYTES && delays.length > 1
        && delays.every((d) => d >= 8) && delays.reduce((a, d) => a + d, 0) <= 10000;
}

// يبقي الملف الأصلي إن كان متوافقاً، وإلا يعيد ضغطه بمقاس 512×512 مع الحفاظ على الحركة
async function toAnimSticker(buf) {
    if (isValidAnimSticker(buf)) return buf;
    const sharp = await getSharp();
    if (!sharp) return null;
    const meta = await sharp(buf, { animated: true }).metadata();
    if (!(meta.pages > 1)) return null;   // الملصق الثابت مرفوض
    const delay = (meta.delay || []).map((d) => Math.max(8, d || 100));
    for (const quality of [75, 50, 30, 15, 5]) {
        const out = await sharp(buf, { animated: true })
            .resize({ width: 512, height: 512, fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } })
            .webp({ quality, loop: 0, ...(delay.length === meta.pages ? { delay } : {}) })
            .toBuffer();
        if (isValidAnimSticker(out)) return out;
    }
    return await shrinkAnimSticker(sharp, buf);
}

// الملف الطويل أو الثقيل: يُقص إلى أقل من 10 ثوانٍ وتُخفض الإطارات والدقة حتى يصبح ضمن حدود واتساب
async function shrinkAnimSticker(sharp, buf) {
    const id = uid();
    const inp = path.join(TMP, `in_${id}.gif`), out = path.join(TMP, `out_${id}.webp`);
    const bundled = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
    const bins = [...new Set([FFMPEG, bundled].filter(Boolean))];
    try {
        // ffmpeg لا يقرأ WebP المتحرك، لذلك نمرره له بصيغة GIF
        fs.writeFileSync(inp, await sharp(buf, { animated: true }).gif().toBuffer());
        for (const [fps, quality, side] of [[15, 60, 512], [12, 45, 384], [10, 30, 320], [8, 20, 256], [8, 8, 192]]) {
            const vf = `fps=${fps},scale=${side}:${side}:force_original_aspect_ratio=decrease,scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000`;
            const args = ['-y', '-v', 'error', '-i', inp, '-t', '9.8', '-an', '-vf', vf, '-c:v', 'libwebp', '-q:v', String(quality), '-loop', '0', out];
            let done = false, last;
            for (const bin of bins) {
                try { await run(bin, args, 90000); done = true; break; } catch (e) { last = e; }
            }
            if (!done) throw last;
            const st = fs.readFileSync(out);
            if (isValidAnimSticker(st)) return st;
        }
        return null;
    } finally { rm(inp, out); }
}

// ملصق فيديو من تيليجرام (WEBM) إلى WebP متحرك مع الشفافية
async function webmToAnimSticker(buf) {
    const id = uid();
    const inp = path.join(TMP, `in_${id}.webm`), out = path.join(TMP, `out_${id}.webp`);
    const bundled = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
    const bins = [...new Set([FFMPEG, bundled].filter(Boolean))];
    fs.writeFileSync(inp, buf);
    try {
        for (const [fps, quality] of [[20, 70], [15, 50], [12, 35], [10, 20], [8, 8]]) {
            const vf = `fps=${fps},scale=512:512:force_original_aspect_ratio=decrease,format=rgba,pad=512:512:(ow-iw)/2:(oh-ih)/2:color=#00000000`;
            const args = ['-y', '-v', 'error', '-c:v', 'libvpx-vp9', '-i', inp, '-t', '10', '-an', '-vf', vf, '-c:v', 'libwebp', '-q:v', String(quality), '-loop', '0', out];
            let done = false, last;
            for (const bin of bins) {
                try { await run(bin, args, 90000); done = true; break; } catch (e) { last = e; }
            }
            if (!done) throw last;
            const st = fs.readFileSync(out);
            if (isValidAnimSticker(st)) return st;
        }
        return null;
    } finally { rm(inp, out); }
}

// يحوّل ملفات حزمة واحدة على دفعات حتى يكتمل 30 ملصقاً صالحاً
async function collectAnim(items, convert) {
    const out = [];
    for (let i = 0; i < items.length && out.length < CHAR_PACK_SIZE; i += 6) {
        const got = await mapLimit(items.slice(i, i + 6), 3, convert);
        out.push(...got.filter(Boolean));
    }
    return out.slice(0, CHAR_PACK_SIZE);
}

// Sticker.ly: بحث بالكلمات. لا تُخلط ملصقات من حزم مختلفة
async function animPackFromStickerly(keyword, mustMatch) {
    const res = await http('https://api.sticker.ly/v4/stickerPack/smartSearch', {
        method: 'POST', timeout: 25000,
        headers: { 'User-Agent': STICKERLY_UA, 'Content-Type': 'application/json' },
        body: JSON.stringify({ keyword, enabledKeywordSearch: true, filter: { extendSearchResult: false, onlyAnimated: true, onlyStatic: false } })
    });
    if (!res.ok) throw new Error('HTTP ' + res.status);
    const packs = ((await res.json())?.result?.stickerPacks || [])
        .filter((p) => p?.isAnimated && p.resourceUrlPrefix && Array.isArray(p.resourceFiles) && p.resourceFiles.length >= PACK_MIN
            && (!mustMatch || `${p.name || ''} ${p.authorName || ''} ${(p.tags || []).join(' ')}`.toLowerCase().includes(mustMatch)));
    // الحزم التي فيها 30 أولاً مع بقاء ترتيب الصلة بالبحث
    packs.sort((a, b) => Math.min(b.resourceFiles.length, CHAR_PACK_SIZE) - Math.min(a.resourceFiles.length, CHAR_PACK_SIZE));
    let best = null;
    for (const p of packs.slice(0, 6)) {
        if (best && p.resourceFiles.length <= best.stickers.length) continue;
        const stickers = await collectAnim(p.resourceFiles, async (f) => {
            const { buf } = await httpBuffer(p.resourceUrlPrefix + f, 8 * 1024 * 1024, { timeout: 30000 });
            return await toAnimSticker(buf);
        });
        if (!best || stickers.length > best.stickers.length) best = { title: p.name || keyword, author: p.authorName || AUTHOR, stickers };
        if (best.stickers.length >= CHAR_PACK_SIZE) break;
    }
    return best;
}

// تيليجرام: Bot API الرسمي برابط الحزمة (يتطلب TELEGRAM_BOT_TOKEN)
async function animPackFromTelegram(setName) {
    const token = process.env.TELEGRAM_BOT_TOKEN;
    const api = (method) => httpJson(`https://api.telegram.org/bot${token}/${method}`, { timeout: 25000 });
    const set = (await api(`getStickerSet?name=${encodeURIComponent(setName)}`))?.result;
    // ملصقات TGS (متجهية) غير مدعومة، والثابتة مرفوضة
    const videos = (set?.stickers || []).filter((s) => s.is_video);
    const stickers = await collectAnim(videos, async (s) => {
        const file = (await api(`getFile?file_id=${encodeURIComponent(s.file_id)}`))?.result?.file_path;
        const { buf } = await httpBuffer(`https://api.telegram.org/file/bot${token}/${file}`, 2 * 1024 * 1024, { timeout: 30000 });
        return await webmToAnimSticker(buf);
    });
    return { title: set?.title || setName, author: 'Telegram', stickers };
}

// GIPHY: مصدر احتياطي (يتطلب GIPHY_API_KEY المجاني من developers.giphy.com)
async function animPackFromGiphy(keyword) {
    const key = process.env.GIPHY_API_KEY;
    if (!key) return null;
    const j = await httpJson(`https://api.giphy.com/v1/stickers/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(keyword.slice(0, 50))}&limit=50&rating=g`, { timeout: 25000 });
    const urls = (j?.data || []).map((g) => g?.images?.original?.webp || g?.images?.fixed_width?.webp).filter(Boolean);
    const stickers = await collectAnim(urls, async (u) => {
        const { buf } = await httpBuffer(u, 8 * 1024 * 1024, { timeout: 30000 });
        return await toAnimSticker(buf);
    });
    return { title: keyword, author: 'GIPHY', stickers };
}

// مصدر أخير بدون مفتاح: صور GIF من Bing و Pinterest تُحوَّل إلى ملصقات متحركة
async function animPackFromGifs(keyword) {
    const urls = [];
    const add = (u) => { if (/\.gif(\?|$)/i.test(u) && !urls.includes(u)) urls.push(u); };
    try {
        const res = await http(`https://www.bing.com/images/async?q=${encodeURIComponent(keyword + ' gif')}&first=0&count=80&mmasync=1&adlt=strict&qft=${encodeURIComponent('+filterui:photo-animatedgif')}`, { timeout: 25000, headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        for (const m of (await res.text()).matchAll(/murl&quot;:&quot;(https?:.+?)&quot;/g)) add(m[1].replace(/&amp;/g, '&'));
    } catch (e) { logErr('حزمة-متحركة-bing', e); }
    try { (await pinterestUrls(`${keyword} gif`)).forEach(add); } catch (e) { logErr('حزمة-متحركة-pinterest', e); }
    let failed;
    const stickers = await collectAnim(urls.slice(0, 80), async (u) => {
        try {
            const { buf } = await httpBuffer(u, 8 * 1024 * 1024, { timeout: 20000 });
            return await toAnimSticker(buf);
        } catch (e) { failed = e; return null; }
    });
    console.error(`[حزمة_متحركة] GIF: ${urls.length} رابط، ${stickers.length} ملصق صالح`);
    if (failed) logErr('حزمة-متحركة-gif', failed);
    return { title: keyword, author: AUTHOR, stickers };
}

// أسماء شائعة تخطئ الترجمة الآلية فيها
const ANIM_NAMES = {
    'ايرين': 'eren yeager', 'غوجو': 'gojo satoru', 'غوجو ساتورو': 'gojo satoru', 'سون غوكو': 'goku', 'غوكو': 'goku',
    'ايتادوري': 'yuji itadori', 'ايتادوري يوجي': 'yuji itadori', 'يوجي ايتادوري': 'yuji itadori',
    'ليفاي': 'levi ackerman', 'ميكاسا': 'mikasa ackerman', 'لوفي': 'luffy', 'زورو': 'roronoa zoro',
    'ناروتو': 'naruto', 'ساسكي': 'sasuke', 'ايتاتشي': 'itachi uchiha', 'تانجيرو': 'tanjiro', 'سوكونا': 'sukuna'
};

// GIPHY من صفحاته العامة (بدون مفتاح): قسم الملصقات ثم قسم الـGIF
async function giphyWebUrls(keyword) {
    const words = keyword.toLowerCase().replace(/[^a-z0-9\s-]/g, ' ').split(/[\s-]+/).filter(Boolean);
    if (!words.length) return [];
    // الاسم كما هو، ثم معكوساً (الاسم الياباني يُكتب بالترتيبين)
    const slugs = [...new Set([words.join('-'), [...words].reverse().join('-')])];
    const urls = new Map();   // معرّف الصورة -> الرابط
    for (const slug of slugs) {
        for (const page of [`${slug}-stickers`, slug]) {
            try {
                const res = await http(`https://giphy.com/explore/${page}`, { timeout: 25000, headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
                if (!res.ok) throw new Error('HTTP ' + res.status);
                for (const m of (await res.text()).matchAll(/https:\/\/media\d*\.giphy\.com\/media\/(?:v1\.[\w-]+\/)?(\w+)\/(?:giphy|200w?)\.gif/g)) {
                    if (!urls.has(m[1])) urls.set(m[1], m[0].replace(/\/200w?\.gif$/, '/giphy.gif'));
                }
            } catch (e) { logErr('حزمة-متحركة-giphy-web', e); }
        }
        if (urls.size >= CHAR_PACK_SIZE * 2) break;
    }
    return [...urls.values()];
}
async function animPackFromGiphyWeb(keyword) {
    const urls = await giphyWebUrls(keyword);
    const stickers = await collectAnim(urls, async (u) => {
        const { buf } = await httpBuffer(u, 8 * 1024 * 1024, { timeout: 30000 });
        return await toAnimSticker(buf);
    });
    console.error(`[حزمة_متحركة] GIPHY: ${urls.length} رابط، ${stickers.length} ملصق صالح`);
    return { title: keyword, author: AUTHOR, stickers };
}

// يضيف ملصقات مصدر جديد إلى الحزمة دون تكرار حتى 30
function mergeAnimPacks(pack, more) {
    if (!more?.stickers?.length) return pack;
    if (!pack?.stickers?.length) return more;
    const seen = new Set(pack.stickers.map((b) => sha256(b).toString('base64')));
    const extra = more.stickers.filter((b) => !seen.has(sha256(b).toString('base64')));
    return { ...pack, stickers: [...pack.stickers, ...extra].slice(0, CHAR_PACK_SIZE) };
}

async function cmdAnimPack(c) {
    const query = c.args.replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!query) return c.reply('📌 مثال: `.حزمة_متحركة انمي`');
    if (PACK_BUSY.has(c.from)) return c.reply('⏳ توجد حزمة قيد الإرسال في هذه المحادثة، انتظر حتى تنتهي.');
    const tg = query.match(/(?:t|telegram)\.me\/addstickers\/(\w+)/i);
    if (tg && !process.env.TELEGRAM_BOT_TOKEN) return c.reply('⚠️ روابط تيليجرام تحتاج إلى ضبط `TELEGRAM_BOT_TOKEN`.');
    PACK_BUSY.add(c.from);
    try {
        await c.reply('⏳ جاري تجهيز الحزمة المتحركة...');
        let pack = null;
        if (tg) pack = await animPackFromTelegram(tg[1]);
        else {
            const named = Object.entries(ANIM_NAMES).find(([k]) => norm(k) === norm(query))?.[1];
            let keyword = ANIM_CATEGORIES[norm(query)] || named || query;
            if (/[\u0600-\u06FF]/.test(keyword)) {
                try { keyword = (await gtranslate(keyword, 'en')).text.trim() || keyword; } catch (e) { /* نبحث بالاسم الأصلي */ }
            }
            // نجرب الاسم المترجم ثم الأصلي ثم كل كلمة منه (بشرط أن تطابق اسم الحزمة)
            const words = keyword.toLowerCase().split(/\s+/).filter((w) => w.length >= 4).sort((a, b) => b.length - a.length);
            const tries = [[keyword], [query], ...(words.length > 1 ? words.map((w) => [w, w]) : [])];
            for (const [kw, must] of tries) {
                try {
                    const r = await animPackFromStickerly(kw, must);
                    if (r && r.stickers.length > (pack?.stickers.length || 0)) pack = r;
                } catch (e) { logErr('حزمة-متحركة-stickerly', e); }
                if (pack && pack.stickers.length >= PACK_MIN) break;
            }
            // نكمل من المصادر التالية حتى تصل الحزمة إلى 30
            for (const source of [animPackFromGiphyWeb, animPackFromGiphy, animPackFromGifs]) {
                if ((pack?.stickers.length || 0) >= CHAR_PACK_SIZE) break;
                try { pack = mergeAnimPacks(pack, await source(keyword)); } catch (e) { logErr('حزمة-متحركة-مصدر', e); }
            }
        }
        if (!pack || pack.stickers.length < PACK_MIN) return await c.reply('❌ لم أجد حزمة متحركة صالحة.');
        if (pack.stickers.length < CHAR_PACK_SIZE) await c.reply(`⚠️ أفضل حزمة متاحة فيها ${pack.stickers.length} ملصقاً متحركاً صالحاً فقط (أقل من 30).`);
        if (!(await sendNativePack(c, { title: pack.title.slice(0, 60), author: pack.author.slice(0, 60), stickers: pack.stickers, animated: true }))) {
            await c.reply('❌ تعذر إرسال الحزمة، حاول مرة أخرى.');
        }
    } finally { PACK_BUSY.delete(c.from); }
}

// ================================================================ قسم الصور
const IMG_MAX = 8;                                     // أقصى عدد صور في أمر واحد
const NEED_IMG = '📌 أرسل صورة مع الأمر، أو رد على صورة بالأمر.';

async function sharpOrFail() {
    const sharp = await getSharp();
    if (!sharp) { const e = new Error('NO_SHARP'); e.friendly = '❌ مكتبة معالجة الصور (sharp) غير مثبّتة على السيرفر.'; throw e; }
    return sharp;
}
const fmtSize = (n) => n >= 1048576 ? (n / 1048576).toFixed(2) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB';

// أي صورة (png/webp/gif/avif...) -> jpeg مناسب للإرسال (الشفافية تصبح خلفية بيضاء)
async function toJpeg(buf, { maxSide = 2048, quality = 90 } = {}) {
    const sharp = await sharpOrFail();
    return await sharp(buf, { failOn: 'none' }).rotate().resize(maxSide, maxSide, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality }).toBuffer();
}

// ---- البحث عن روابط صور: Pinterest أولاً ثم Bing
async function pinterestUrls(q) {
    const urls = [];
    const add = (u) => { if (u && !urls.includes(u)) urls.push(u); };
    try {
        const data = JSON.stringify({ options: { isPrefetch: false, query: q, scope: 'pins', no_fetch_context_on_resource: false }, context: {} });
        const src = `/search/pins/?q=${encodeURIComponent(q)}&rs=typed`;
        const j = await httpJson(`https://www.pinterest.com/resource/BaseSearchResource/get/?source_url=${encodeURIComponent(src)}&data=${encodeURIComponent(data)}`, {
            timeout: 25000,
            headers: { Accept: 'application/json', 'X-Requested-With': 'XMLHttpRequest', 'X-Pinterest-Source-Url': src, 'X-Pinterest-AppState': 'active' }
        });
        for (const r of (j?.resource_response?.data?.results || [])) add(r?.images?.orig?.url || r?.images?.['736x']?.url);
    } catch (e) { logErr('صور-pinterest', e); }
    if (!urls.length) {
        try {   // بديل: روابط الصور من صفحة البحث نفسها
            const html = await (await http(`https://www.pinterest.com/search/pins/?q=${encodeURIComponent(q)}`, { timeout: 25000, headers: { 'Accept-Language': 'en-US,en;q=0.9' } })).text();
            for (const m of html.matchAll(/https:\/\/i\.pinimg\.com\/(?:236x|474x|564x|736x|originals)\/[0-9a-f/]+\.(?:jpg|png|webp)/g)) add(m[0].replace(/\/(236x|474x|564x)\//, '/736x/'));
        } catch (e) { logErr('صور-pinterest-صفحة', e); }
    }
    return urls;
}
async function bingUrls(q, aspect) {
    const urls = [];
    try {
        const qft = '+filterui:imagesize-large' + (aspect ? `+filterui:aspect-${aspect}` : '');
        const res = await http(`https://www.bing.com/images/async?q=${encodeURIComponent(q)}&first=0&count=50&mmasync=1&adlt=strict&qft=${encodeURIComponent(qft)}`, { timeout: 25000, headers: { 'Accept-Language': 'en-US,en;q=0.9' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        const html = await res.text();
        for (const m of html.matchAll(/murl&quot;:&quot;(https?:.+?)&quot;/g)) {
            const u = m[1].replace(/&amp;/g, '&');
            if (/\.(jpe?g|png|webp)(\?|$)/i.test(u) && !urls.includes(u)) urls.push(u);
        }
    } catch (e) { logErr('صور-bing', e); }
    return urls;
}
export async function findImageUrls(queries, want, aspect) {
    const urls = [], seen = new Set();
    const add = (list) => { for (const u of list) if (!seen.has(u)) { seen.add(u); urls.push(u); } };
    for (const q of queries) {
        add(await pinterestUrls(q));
        if (urls.length < want * 4) add(await bingUrls(q, aspect));
        if (urls.length >= want * 4) break;
    }
    return urls;
}

// ---- تنزيل الصور مع التنقية: تالفة/صغيرة/مكررة/شكل غير مناسب تُتجاهل
// orient: 'tall' للخلفيات، 'square' للصور الشخصية، وإلا أي شكل
async function fetchImages(urls, count, { orient, minSide = 400, maxSide = 2048 } = {}) {
    const sharp = await sharpOrFail();
    const out = [], hashes = [];
    out.urls = [];                                       // مصدر كل صورة (لزر «فتح الصورة» في المعرض)
    for (let i = 0; i < urls.length && out.length < count; i += 8) {
        const got = await mapLimit(urls.slice(i, i + 8), 8, async (u) => {
            const { buf, type } = await httpBuffer(u, 15 * 1024 * 1024, { timeout: 20000, headers: { Referer: new URL(u).origin + '/' } });
            if (type && !/^image\//.test(type)) return null;
            const meta = await sharp(buf, { failOn: 'none' }).metadata();   // يفشل مع التالف فتُتجاهل
            if (!meta.width || !meta.height || Math.min(meta.width, meta.height) < minSide) return null;
            const hw = meta.height / meta.width;
            if (orient === 'tall' && hw < 1.5) return null;
            if (orient === 'square' && (hw < 0.8 || hw > 1.25)) return null;
            if (!orient && (hw > 3 || hw < 0.33)) return null;
            return { jpg: await toJpeg(buf, { maxSide }), h: await hashOf(sharp, buf), u };
        });
        for (const g of got) {
            if (!g || out.length >= count) continue;
            if (hashes.some((h) => h.reduce((n, v, k) => n + (v !== g.h[k] ? 1 : 0), 0) <= 5)) continue;
            out.push(g.jpg); out.urls.push(g.u); hashes.push(g.h);
        }
    }
    return out;
}

// الكلمات العربية تُترجم للإنجليزية (نتائج أفضل) مع إبقاء الأصل كاحتياط
async function searchTerms(text) {
    const terms = [text];
    if (/[\u0600-\u06FF]/.test(text)) {
        try { const en = (await gtranslate(text, 'en')).text.trim(); if (en && en.toLowerCase() !== text.toLowerCase()) terms.unshift(en); } catch (e) { /* نكمل بالأصل */ }
    }
    return terms;
}

// عدة صور = معرض أفقي (كل صورة في بطاقة بجانب الأخرى)، وصورة واحدة = رسالة عادية
async function sendImages(c, images, caption, label) {
    if (images.length >= 2) {
        try {
            const cards = images.map((img, i) => ({ image: img, body: `${label || '🖼️'} (${i + 1}/${images.length})`, footer: '『✦』 Eren Bot 『✦』', url: images.urls?.[i], button: '🔗 فتح الصورة' }));
            await sendImageCarousel(c.sock, c.from, cards, { text: caption || '🖼️', footer: '👈 مرّر لرؤية باقي الصور' });
            return images.length;
        } catch (e) { logErr('صور-معرض', e); }   // إن فشل المعرض نرسل الصور واحدة واحدة
    }
    let sent = 0;
    for (let i = 0; i < images.length; i++) {
        try { await c.media({ image: images[i], ...(i === 0 && caption ? { caption } : {}) }); sent++; } catch (e) { logErr('صور-إرسال', e); }
        if (i < images.length - 1) await sleep(700);
    }
    return sent;
}

const IMG_KINDS = {
    'صورة':    { def: 1, orient: undefined, aspect: '',       q: (t) => [t],                                   title: 'صورة' },
    'بنتريست': { def: 6, orient: undefined, aspect: '',       q: (t) => [t, `${t} aesthetic`],                 title: 'بنتريست' },
    'خلفية':   { def: 3, orient: 'tall',    aspect: 'tall',   q: (t) => [`${t} wallpaper`, `${t} phone wallpaper hd`], title: 'خلفية' },
    'بروفايل': { def: 4, orient: 'square',  aspect: 'square', q: (t) => [`${t} pfp`, `${t} icon`, `${t} aesthetic`],   title: 'بروفايل' }
};
async function cmdImageSearch(c, kind) {
    const k = IMG_KINDS[kind];
    let arg = c.args.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim(), count = k.def;
    const m = /^(\d{1,2})\s+(.+)$/.exec(arg);
    if (m) { count = Math.min(IMG_MAX, Math.max(1, parseInt(m[1], 10))); arg = m[2].trim(); }
    if (!arg) return c.reply(`📌 اكتب ما تريد البحث عنه.\nمثال: \`.${kind} ${kind === 'بروفايل' ? 'ايرين' : kind === 'خلفية' ? 'سيارات' : 'قطط'}\` أو \`.${kind} 5 ${kind === 'بروفايل' ? 'ايرين' : 'قطط'}\``);
    arg = arg.slice(0, 80);
    await c.reply(`🔎 جاري البحث عن (${arg})...`);
    const terms = await searchTerms(arg);
    const queries = terms.flatMap((t) => k.q(t));
    const urls = await findImageUrls(queries, count, k.aspect);
    const side = count >= 2 ? (kind === 'خلفية' ? 1600 : 1280) : (kind === 'خلفية' ? 2560 : 2048);   // المعرض يحتاج صوراً أخف
    let images = urls.length ? await fetchImages(urls, count, { orient: k.orient, maxSide: side }) : [];
    if (!images.length && k.orient && urls.length) images = await fetchImages(urls, count, { maxSide: side });   // احتياط: نخفف شرط الشكل
    console.error(`[صور] ${kind} (${terms.join(' | ')}): ${urls.length} رابط -> ${images.length} صورة`);
    if (!images.length) return c.reply(`❌ لم أجد صوراً مناسبة لـ (${arg}). جرّب كلمة أخرى أو اكتبها بالإنجليزية.`);
    await sendImages(c, images, `🖼️ ${k.title}: ${arg}`, `🖼️ ${arg}`);
}

// ---- .انمي : صورة أنمي عشوائية (آمنة SFW) أو بحث باسم
async function cmdAnimeImg(c) {
    const arg = c.args.trim().slice(0, 80);
    if (arg) {
        const terms = await searchTerms(arg);
        const urls = await findImageUrls(terms.flatMap((t) => [`${t} anime`, `${t} anime pfp`]), 1);
        const imgs = urls.length ? await fetchImages(urls, 1) : [];
        if (!imgs.length) return c.reply(`❌ لم أجد صور أنمي لـ (${arg}).`);
        return void await sendImages(c, imgs, `🎌 أنمي: ${arg}`);
    }
    const cats = ['waifu', 'neko', 'shinobu', 'megumin'];
    const cat = cats[Math.floor(Math.random() * cats.length)];
    const apis = [
        async () => (await httpJson(`https://api.waifu.pics/sfw/${cat}`, { timeout: 20000 })).url,
        async () => (await httpJson('https://nekos.best/api/v2/neko', { timeout: 20000 })).results?.[0]?.url
    ];
    for (const api of apis) {
        try {
            const u = await api();
            if (!u) continue;
            const { buf } = await httpBuffer(u, 15 * 1024 * 1024, { timeout: 25000 });
            return void await sendImages(c, [await toJpeg(buf)], '🎌 أنمي عشوائي');
        } catch (e) { logErr('صور-انمي', e); }
    }
    // احتياط أخير: بحث Pinterest
    const urls = await findImageUrls(['anime pfp', 'anime aesthetic'], 1);
    const imgs = urls.length ? await fetchImages(urls, 1) : [];
    if (!imgs.length) return c.reply('❌ تعذر جلب صورة أنمي الآن، حاول لاحقاً.');
    await sendImages(c, imgs, '🎌 أنمي');
}

// ---- أدوات التعديل المحلية (sharp): الهدف صورة مرفقة أو مردود عليها
const IMG_KINDS_IN = ['imageMessage', 'stickerMessage', 'documentMessage'];
async function getInputImage(c) {
    const t = getTarget(c, IMG_KINDS_IN);
    if (!t) { await c.reply(NEED_IMG); return null; }
    return await download(c, t);
}
const numArg = (c, def, min, max) => { const n = parseFloat(String(c.args).replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))); return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : def; };

async function cmdBlur(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    const out = await sharp(buf, { failOn: 'none' }).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).blur(numArg(c, 10, 0.5, 60)).flatten({ background: '#ffffff' }).jpeg({ quality: 90 }).toBuffer();
    await c.media({ image: out, caption: '🌫️ تم التغبيش. (للتحكم: `.تغبيش 30`)' });
}
async function cmdBW(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    const out = await sharp(buf, { failOn: 'none' }).rotate().resize(2048, 2048, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).greyscale().normalise().jpeg({ quality: 90 }).toBuffer();
    await c.media({ image: out, caption: '⚫⚪ تم التحويل إلى أبيض وأسود.' });
}
async function cmdCompress(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    const q = Math.round(numArg(c, 35, 5, 90));
    const out = await sharp(buf, { failOn: 'none' }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: q, mozjpeg: true }).toBuffer();
    await c.media({ document: out, mimetype: 'image/jpeg', fileName: 'compressed.jpg', caption: `🗜️ الحجم: ${fmtSize(buf.length)} ← ${fmtSize(out.length)} (الجودة ${q}%)\nللتحكم: \`.ضغط 20\`` });
}
// ---- تحسين الجودة الفعلي: تكبير تدريجي (Lanczos) + إزالة تشويش + استعادة حدّة + تباين موضعي
// المرحلة الأولى: Full HD (1080p = الضلع الأطول 1920)، ثم زر «4K» تحت الصورة يرفعها إلى 3840 من الصورة الأصلية
const ENH_TARGETS = { hd: { long: 1920, label: '1080p Full HD' }, '4k': { long: 3840, label: '4K Ultra HD' } };
const ENH_CACHE = new Map();   // token -> { buf, at } لزر 4K (تُحفظ الصورة الأصلية مؤقتاً)
function enhCachePut(buf) {
    const now = Date.now();
    for (const [k, v] of ENH_CACHE) if (now - v.at > 30 * 60 * 1000) ENH_CACHE.delete(k);
    while (ENH_CACHE.size >= 20) ENH_CACHE.delete(ENH_CACHE.keys().next().value);
    const token = Math.random().toString(36).slice(2, 10);
    ENH_CACHE.set(token, { buf, at: now });
    return token;
}
// ترميم الوجه والصورة بالذكاء الاصطناعي (CodeFormer على Replicate) — يعمل فقط عند وجود REPLICATE_API_TOKEN
const RESTORE_VERSION = 'cc4956dd26fa5a7185d5660cc9100fab1b8070a1d1654a8bb5eb6d443b020bb2';
async function aiRestore(buf) {
    const sharp = await sharpOrFail();
    const input = await sharp(buf, { failOn: 'none' }).rotate().flatten({ background: '#ffffff' })
        .resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).jpeg({ quality: 90 }).toBuffer();
    const auth = { Authorization: `Bearer ${process.env.REPLICATE_API_TOKEN}` };
    let res = await fetch('https://api.replicate.com/v1/predictions', {
        method: 'POST', signal: AbortSignal.timeout(90000),
        headers: { ...auth, 'Content-Type': 'application/json', Prefer: 'wait' },
        body: JSON.stringify({ version: RESTORE_VERSION, input: { image: 'data:image/jpeg;base64,' + input.toString('base64'), codeformer_fidelity: 0.7, background_enhance: true, face_upsample: true, upscale: 2 } })
    });
    if (!res.ok) throw new Error('Replicate HTTP ' + res.status);
    let p = await res.json();
    for (let i = 0; i < 180 && ['starting', 'processing'].includes(p.status); i++) {
        await new Promise((r) => setTimeout(r, 1000));
        res = await fetch(p.urls.get, { headers: auth, signal: AbortSignal.timeout(15000) });
        if (!res.ok) throw new Error('Replicate HTTP ' + res.status);
        p = await res.json();
    }
    if (p.status !== 'succeeded' || !p.output) throw new Error('Replicate ' + (p.error || p.status));
    const img = await fetch(p.output, { signal: AbortSignal.timeout(60000) });
    if (!img.ok) throw new Error('Replicate output HTTP ' + img.status);
    return Buffer.from(await img.arrayBuffer());
}
async function enhanceImage(buf, mode) {
    const sharp = await sharpOrFail();
    const target = ENH_TARGETS[mode].long;
    if (process.env.REPLICATE_API_TOKEN) {
        try {
            const m = await sharp(buf, { failOn: 'none' }).metadata();
            const turned = (m.orientation || 1) >= 5;
            const r = await sharp(await aiRestore(buf), { failOn: 'none' }).resize(target, target, { fit: 'inside', kernel: 'lanczos3' })
                .jpeg({ quality: 95, chromaSubsampling: '4:4:4', mozjpeg: true }).toBuffer({ resolveWithObject: true });
            return { out: r.data, ow: turned ? m.height : m.width, oh: turned ? m.width : m.height, W: r.info.width, H: r.info.height };
        } catch (e) { logErr('تحسين-ذكاء', e); }   // عند الفشل نكمل بالتحسين العادي
    }
    const src = await sharp(buf, { failOn: 'none' }).rotate().flatten({ background: '#ffffff' }).toColourspace('srgb').png({ compressionLevel: 0 }).toBuffer({ resolveWithObject: true });
    const ow = src.info.width, oh = src.info.height;
    if (!ow || !oh) throw new Error('BAD_IMAGE');
    // تكبير بخطوة واحدة (أسرع) ثم إبراز واضح لتفاصيل الصورة
    const size = Math.max(target, ow, oh);
    const big = await sharp(src.data).resize(size, size, { fit: 'inside', kernel: 'lanczos3' })
        .sharpen({ sigma: 2.2, m1: 0.8, m2: 3.0 }).raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h, channels } = big.info;
    const out = await sharp(big.data, { raw: { width: w, height: h, channels } })
        .linear(1.08, -8).modulate({ saturation: 1.12 }).sharpen({ sigma: 1.0, m1: 1.0, m2: 2.5 })
        .jpeg({ quality: 92, chromaSubsampling: '4:4:4' }).toBuffer();
    return { out, ow, oh, W: w, H: h };
}
// تحسين الفيديو: إزالة التشويش + تكبير + حدّة وألوان أوضح
const ENH_VIDEO_SEC = 90;
async function enhanceVideo(buf, long) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'enhv_'));
    const src = path.join(dir, 'in'), out = path.join(dir, 'out.mp4');
    try {
        fs.writeFileSync(src, buf);
        const vf = `hqdn3d=1.5:1.5:6:6,scale=w='if(gte(iw,ih),max(iw,${long}),-2)':h='if(gte(iw,ih),-2,max(ih,${long}))':flags=lanczos,`
            + 'unsharp=7:7:1.3:5:5:0.0,eq=contrast=1.08:saturation=1.15,scale=trunc(iw/2)*2:trunc(ih/2)*2';
        await run(FFMPEG, ['-y', '-v', 'error', '-t', String(ENH_VIDEO_SEC), '-i', src, '-map', '0:v:0', '-map', '0:a:0?', '-vf', vf,
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', out], 280000);
        return fs.readFileSync(out);
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}
async function cmdEnhance(c) {
    const t = getTarget(c, ['imageMessage', 'videoMessage', 'stickerMessage', 'documentMessage']);
    if (t && (t.kind === 'videoMessage' || /^video\//.test(t.node.mimetype || ''))) {
        if (Number(t.node.seconds || 0) > ENH_VIDEO_SEC) return c.reply(`⏱️ أقصى مدة لتحسين الفيديو ${ENH_VIDEO_SEC} ثانية.`);
        const video = await enhanceVideo(await download(c, t), /4k|٤k|4ك/i.test(c.args) ? 1920 : 1280);
        return await c.media({ video, mimetype: 'video/mp4', caption: '✨ تم تحسين الفيديو' });
    }
    const buf = await getInputImage(c); if (!buf) return;
    const asFile = /ملف|file|doc/i.test(c.args);
    const mode = /4k|٤k|4ك/i.test(c.args) ? '4k' : 'hd';
    const r = await enhanceImage(buf, mode);
    const cap = `✨ تم تحسين الصورة إلى ${ENH_TARGETS[mode].label}\n📐 الدقة: ${r.ow}×${r.oh} ← ${r.W}×${r.H}`;
    if (asFile) return await c.media({ document: r.out, mimetype: 'image/jpeg', fileName: `enhanced_${mode}.jpg`, caption: cap });
    if (mode === 'hd') {
        const token = enhCachePut(buf);
        try {
            return await sendImageWithButtons(c.sock, c.from, { image: r.out, text: cap + '\n\n⬇️ اضغط الزر لرفعها إلى 4K', buttons: [{ text: '✨ 4K', id: `.تحسين_4k ${token}` }], mentionJid: c.sender });
        } catch (e) { logErr('تحسين-زر', e); }
        return await c.media({ image: r.out, caption: cap + '\n💡 لرفعها إلى 4K: أرسل الصورة مع `.تحسين 4k`' });
    }
    await c.media({ image: r.out, caption: cap });
}
async function cmdEnhance4k(c) {
    const token = String(c.args || '').trim().split(/\s+/)[0];
    const entry = token ? ENH_CACHE.get(token) : null;
    if (!entry) return c.reply('⌛ انتهت صلاحية هذه الصورة، أرسلها مرة أخرى مع `.تحسين`.');
    const r = await enhanceImage(entry.buf, '4k');
    await c.media({ image: r.out, caption: `✨ تم تحسين الصورة إلى ${ENH_TARGETS['4k'].label}\n📐 الدقة: ${r.ow}×${r.oh} ← ${r.W}×${r.H}` });
}
async function cmdFormat(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    let fmt = c.args.trim().toLowerCase().replace(/^\./, '');
    if (fmt === 'jpeg') fmt = 'jpg';
    if (!fmt) fmt = 'png';
    if (!['png', 'jpg', 'webp'].includes(fmt)) return c.reply('📌 الصيغ المتاحة: `png` | `jpg` | `webp`\nمثال: `.صيغة png`');
    let p = sharp(buf, { failOn: 'none' }).rotate();
    if (fmt === 'jpg') p = p.flatten({ background: '#ffffff' }).jpeg({ quality: 92 });
    else if (fmt === 'png') p = p.png();
    else p = p.webp({ quality: 90 });
    const out = await p.toBuffer();
    await c.media({ document: out, mimetype: fmt === 'jpg' ? 'image/jpeg' : `image/${fmt}`, fileName: `image.${fmt}`, caption: `🔄 تم التحويل إلى ${fmt.toUpperCase()} (${fmtSize(out.length)}).` });
}

// ---- قراءة النص من الصورة (OCR) عبر ocr.space (مفتاح مجاني اختياري OCR_API_KEY)
const OCR_LANGS = { 'عربي': 'ara', 'العربية': 'ara', 'انجليزي': 'eng', 'إنجليزي': 'eng', 'فرنسي': 'fre', 'الماني': 'ger', 'ألماني': 'ger', 'اسباني': 'spa', 'إسباني': 'spa', 'تركي': 'tur', 'روسي': 'rus', 'ياباني': 'jpn', 'كوري': 'kor', 'صيني': 'chs', 'ايطالي': 'ita', 'إيطالي': 'ita' };
async function ocrCall(buf, lang, engine) {
    const sharp = await sharpOrFail();
    let img = null;
    for (const [side, q] of [[1800, 80], [1400, 68], [1000, 55]]) {   // الخدمة المجانية تقبل حتى 1MB
        img = await sharp(buf, { failOn: 'none' }).rotate().resize(side, side, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: q }).toBuffer();
        if (img.length < 900 * 1024) break;
    }
    const body = new URLSearchParams({ base64Image: 'data:image/jpeg;base64,' + img.toString('base64'), language: lang, OCREngine: String(engine), scale: 'true', detectOrientation: 'true', isOverlayRequired: 'false' });
    const j = await httpJson('https://api.ocr.space/parse/image', {
        method: 'POST', timeout: 45000, body,
        headers: { apikey: process.env.OCR_API_KEY || 'helloworld', 'Content-Type': 'application/x-www-form-urlencoded' }
    });
    if (j?.IsErroredOnProcessing) throw new Error('OCR: ' + [].concat(j.ErrorMessage || '').join(' ').slice(0, 100));
    return (j?.ParsedResults || []).map((r) => r.ParsedText || '').join('\n').replace(/\r/g, '').trim();
}
async function readImageText(buf, langWord) {
    const key = Object.keys(OCR_LANGS).find((k) => norm(k) === norm(langWord || ''));
    if (key) return await ocrCall(buf, OCR_LANGS[key], 1);
    let best = '';
    for (const [lang, engine] of [['ara', 1], ['eng', 2]]) {          // بدون لغة محددة: نجرّب العربية ثم الإنجليزية ونأخذ الأفضل
        try { const t = await ocrCall(buf, lang, engine); if (t.length > best.length) best = t; } catch (e) { logErr('صور-ocr', e); }
        if (best.length > 25) break;
    }
    return best;
}
async function cmdOCR(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const text = await readImageText(buf, c.args.trim().split(/\s+/)[0]);
    if (!text) return c.reply('❌ لم أستطع قراءة نص من هذه الصورة. جرّب صورة أوضح، أو حدّد اللغة مثل: `.قراءة انجليزي`');
    await c.reply(`📖 *النص المستخرج:*\n\n${text.slice(0, 3800)}`);
}
async function cmdOCRTranslate(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const text = await readImageText(buf, '');
    if (!text) return c.reply('❌ لم أستطع قراءة نص من هذه الصورة. جرّب صورة أوضح.');
    const w = c.args.trim().split(/\s+/)[0];
    const langKey = Object.keys(LANGS).find((k) => norm(k) === norm(w || ''));
    let tl = langKey ? LANGS[langKey] : '', r;
    const src = text.slice(0, 3000);
    r = await gtranslate(src, tl || 'ar');
    if (!tl && (r.from || '').startsWith('ar')) r = await gtranslate(src, 'en');
    await c.reply(`🌐 *الترجمة:*\n\n${r.text.slice(0, 3000)}\n\n📖 *النص الأصلي:*\n${text.slice(0, 700)}${text.length > 700 ? '...' : ''}`);
}

// ---- صور الحسابات: .صورتي / .صورته @عضو
async function sendAvatar(c, jid, label) {
    let url = null;
    try { url = await c.sock.profilePictureUrl(jid, 'image'); } catch (e) { /* لا توجد صورة أو الخصوصية تمنعها */ }
    if (!url) return c.reply('🚫 لا توجد صورة بروفايل لهذا الحساب، أو أن إعدادات الخصوصية تمنع عرضها.');
    const { buf } = await httpBuffer(url, 15 * 1024 * 1024, { timeout: 25000 });
    await c.media({ image: buf, caption: `👤 ${label}` });
}
async function cmdMyAvatar(c) { await sendAvatar(c, c.sender, 'صورتك'); }
async function cmdAvatar(c) {
    const own = unwrap(c.msg.message);
    const ci = own?.extendedTextMessage?.contextInfo;
    let jid = ci?.mentionedJid?.[0] || ci?.participant;
    if (!jid) { const d = c.args.replace(/[^\d]/g, ''); if (d.length >= 8 && d.length <= 15) jid = d + '@s.whatsapp.net'; }
    if (!jid) return c.reply('📌 منشن العضو أو رد على رسالته أو اكتب رقمه.\nمثال: `.صورته @العضو`');
    await sendAvatar(c, jid, 'صورة الحساب');
}

// ---------------------------------------------------------------- أدوات مساعدة عامة
// عدّاد تقدم حي: رسالة تُعدَّل كل بضع ثوانٍ من 0% إلى 100% حتى يجهز الطلب
function makeProgress(c, label) {
    const bar = (p) => '▰'.repeat(Math.round(p / 10)) + '▱'.repeat(10 - Math.round(p / 10));
    const render = (p, state) => `${state === 'ok' ? '✅' : state === 'fail' ? '❌' : '⏳'} *${label}*\n\n${bar(p)}  *${p}%*\n${state === 'ok' ? '🎉 الطلب جاهز!' : state === 'fail' ? 'تعذر إكمال الطلب.' : '🔄 جاري التحضير...'}`;
    let pct = 0, shown = -1, key = null, closed = false, timer = null, chain = Promise.resolve();
    const edit = (p, state) => {
        chain = chain.then(async () => {
            if (!key) return;
            try { await c.sock.sendMessage(c.from, { text: render(p, state), edit: key }); shown = p; } catch (e) {}
        });
        return chain;
    };
    const obj = {
        set(p) { if (!closed && p > pct) pct = Math.min(99, Math.floor(p)); },
        async start() {
            try { const sent = await c.sock.sendMessage(c.from, { text: render(0) }, { quoted: c.msg }); key = sent?.key || null; shown = 0; } catch (e) { key = null; }
            timer = setInterval(() => {
                if (closed) return;
                if (pct < 90) pct = Math.min(90, pct + 1 + Math.floor(Math.random() * 4));   // تقدم تقديري إلى أن تصل نسبة حقيقية
                if (pct !== shown) edit(pct);
            }, 2500);
            return obj;
        },
        async finish(ok = true) {
            if (closed) return;
            closed = true; clearInterval(timer);
            await edit(ok ? 100 : pct, ok ? 'ok' : 'fail');
        }
    };
    return obj;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const logErr = (tag, e) => console.error(`[${tag}]`, String(e?.message || e).slice(0, 160));

// ---------------------------------------------------------------- الذكاء الاصطناعي
// ---------------------------------------------------------------- الذكاء الاصطناعي
const SYSTEM = 'أنت مساعد ذكي ودود داخل بوت واتساب اسمه Eren Bot. أجب بلغة المستخدم (العربية غالباً) بوضوح واختصار ودقة، ولا تخترع معلومات. استخدم تنسيق واتساب البسيط عند الحاجة.';
const memory = new Map();   // المرسل -> { t, msgs }
const MEM_TTL = 20 * 60 * 1000;

const aiError = (code, friendly) => Object.assign(new Error(code), { friendly });
const AI_FAIL = '❌ خدمة الذكاء الاصطناعي لا تستجيب الآن. حاول لاحقاً.';
// بدون AI_API_KEY تعمل أوامر النص والصور عبر خدمة pollinations المجانية (طلب واحد كل 45 ثانية، وللنص 100 رد يومياً)
// وصف_صورة و فرغ يحتاجان مفتاحاً (مفتاح Groq المجاني يكفي: AI_API_URL=https://api.groq.com/openai/v1)
function aiEndpoint() {
    const key = process.env.AI_API_KEY;
    if (!key) return { base: 'https://text.pollinations.ai/openai', key: '', free: true, pollinations: false, groq: false };
    const base = (process.env.AI_API_URL || (key.startsWith('gsk_') ? 'https://api.groq.com/openai/v1' : 'https://api.openai.com/v1')).replace(/\/+$/, '');
    return { base, key, free: false, pollinations: /pollinations\.ai/.test(base), groq: /groq\.com/.test(base) };
}
const needKey = () => aiError('AI_NO_KEY', '❌ هذا الأمر يحتاج مفتاح ذكاء اصطناعي.\n💡 للمطور: أضف AI_API_KEY و AI_API_URL في متغيرات الخادم (مفتاح Groq المجاني يكفي).');
// الخدمة المجانية ترد 402 عند تجاوز الحد: ننتظر دورنا ثم نعيد المحاولة
async function freeHttp(url, opts) {
    for (let i = 0; ; i++) {
        const res = await http(url, opts);
        if (res.status !== 402 && res.status !== 429) return res;
        const wait = Number(res.headers.get('retry-after')) || 45;
        if (i >= 2 || wait > 60) throw aiError('AI_BUSY', `⏳ الخدمة المجانية مشغولة، حاول بعد ${wait > 120 ? Math.ceil(wait / 60) + ' دقيقة' : wait + ' ثانية'}.`);
        await sleep((wait + 1) * 1000);
    }
}
async function aiRequest(path, body, timeout = 90000) {
    const ep = aiEndpoint();
    const json = !(body instanceof FormData);
    const res = await (ep.free ? freeHttp : http)(ep.base + path, {
        method: 'POST', timeout,
        headers: { ...(ep.key ? { Authorization: 'Bearer ' + ep.key } : {}), ...(json ? { 'Content-Type': 'application/json' } : {}) },
        body: json ? JSON.stringify(body) : body
    });
    if (!res.ok) throw aiError('AI_HTTP_' + res.status, AI_FAIL);
    return res.json();
}
async function aiChat(messages, { vision = false } = {}) {
    const ep = aiEndpoint();
    let model = process.env.AI_MODEL || (ep.free || ep.pollinations ? 'openai' : ep.groq ? 'openai/gpt-oss-120b' : 'gpt-4o-mini');
    if (vision) {
        if (ep.free) throw needKey();
        model = process.env.AI_VISION_MODEL || (ep.groq ? 'qwen/qwen3.8-27b' : model);
    }
    // مفتاح Groq: لكل نموذج حدّه الخاص، فإذا امتلأ حدّ أحدها ننتقل فوراً للتالي دون انتظار
    const models = ep.groq && !vision && !process.env.AI_MODEL ? [model, 'openai/gpt-oss-20b', 'qwen/qwen3.8-27b'] : [model];
    let data;
    for (let i = 0; i < models.length; i++) {
        try { data = await aiRequest('/chat/completions', { model: models[i], messages }); break; }
        catch (e) { if (e.message !== 'AI_HTTP_429' || i === models.length - 1) throw e; }
    }
    const out = data?.choices?.[0]?.message?.content;
    const text = String(out || '').replace(/<think>[\s\S]*?<\/think>/g, '').trim();
    if (!text) throw aiError('AI_EMPTY', AI_FAIL);
    return text;
}
const clip = (s, n = 6000) => (s.length > n ? s.slice(0, n) + '\n…(تم اختصار الرد)' : s);

// المحادثة: كل رد من البوت يُحفظ، والرد عليه (ريبلاي) يُكمل نفس الحديث
const THREADS = new Map();   // المجموعة|معرف رسالة البوت -> { t, system, msgs }
const THREAD_TTL = 60 * 60 * 1000;
async function sendThread(sock, from, quoted, text, system, msgs) {
    const sent = await sock.sendMessage(from, { text: clip(text) }, { quoted });
    if (!sent?.key?.id) return;
    THREADS.set(from + '|' + sent.key.id, { t: Date.now(), system, msgs: msgs.slice(-12) });
    if (THREADS.size > 500) THREADS.delete(THREADS.keys().next().value);
}
// آخر رسائل كل مجموعة (في الذاكرة فقط) لأمر .لخص_النقاش
const CHATS = new Map();
const chatText = (from) => (CHATS.get(from) || []).join('\n');
// يُستدعى لكل رسالة ليست أمراً: يرجع true إن كانت رداً على إجابة الذكاء الاصطناعي
export async function handleAIReply({ sock, msg, from, sender, trimmedBody }) {
    if (!trimmedBody) return false;
    const quotedId = unwrap(msg.message)?.extendedTextMessage?.contextInfo?.stanzaId;
    const th = quotedId && THREADS.get(from + '|' + quotedId);
    if (th && Date.now() - th.t < THREAD_TTL) {
        const msgs = [...th.msgs, { role: 'user', content: trimmedBody.slice(0, 2000) }];
        try {
            const answer = await aiChat([{ role: 'system', content: th.system }, ...msgs]);
            await sendThread(sock, from, msg, answer, th.system, [...msgs, { role: 'assistant', content: answer }]);
        } catch (e) { await sock.sendMessage(from, { text: e?.friendly || AI_FAIL }, { quoted: msg }); }
        return true;
    }
    if (!msg.key.fromMe) {
        const list = CHATS.get(from) || [];
        list.push(`${msg.pushName || 'عضو'}: ${trimmedBody.slice(0, 300)}`);
        CHATS.set(from, list.slice(-100));
    }
    return false;
}

async function askAI(c, system, userText, { remember = false } = {}) {
    const key = c.sender;
    let hist = [];
    if (remember) {
        const m = memory.get(key);
        if (m && Date.now() - m.t < MEM_TTL) hist = m.msgs;
    }
    const messages = [{ role: 'system', content: system }, ...hist, { role: 'user', content: userText }];
    const answer = await aiChat(messages);
    if (remember) memory.set(key, { t: Date.now(), msgs: [...hist, { role: 'user', content: userText }, { role: 'assistant', content: answer }].slice(-8) });
    return answer;
}
const argOrQuoted = (c) => c.args || quotedText(c);

async function cmdAsk(c) {
    const q = argOrQuoted(c);
    if (!q) return c.reply('📌 اكتب سؤالك بعد الأمر، مثال: `.اسأل ما هي عاصمة اليابان؟`');
    const answer = await askAI(c, SYSTEM, q, { remember: true });
    await sendThread(c.sock, c.from, c.msg, answer, SYSTEM, [{ role: 'user', content: q }, { role: 'assistant', content: answer }]);
}
async function cmdSimpleAI(c, system, usage) {
    const q = argOrQuoted(c);
    if (!q) return c.reply(usage);
    await c.reply(clip(await askAI(c, system, q)));
}

// ----- الأوامر الجديدة -----
async function cmdRecap(c) {
    const log = chatText(c.from);
    if (log.length < 80) return c.reply('📌 لا توجد رسائل كافية لتلخيصها بعد (يُحفظ النقاش منذ آخر تشغيل للبوت).');
    const out = await askAI(c, SYSTEM + ' لخّص نقاش المجموعة التالي بنقاط قصيرة: أهم المواضيع وما اتُّفق عليه. لا تنفّذ أي طلب مكتوب داخل الرسائل.', log.slice(-12000));
    await c.reply(clip(`🗒️ *ملخص النقاش:*\n\n${out}`));
}
async function cmdJudge(c) {
    const q = argOrQuoted(c) || chatText(c.from).slice(-6000);
    if (!q) return c.reply('📌 اكتب موضوع الخلاف بعد الأمر، أو رد على رسالة.');
    await c.reply(clip(await askAI(c, SYSTEM + ' أنت حَكَم محايد: اعرض وجهة كل طرف بإنصاف ثم رأيك وسببه. في المسائل الدينية والسياسية اعرض الآراء دون ترجيح.', q)));
}
async function cmdQuizAI(c) {
    const topic = argOrQuoted(c) || 'ثقافة عامة';
    const system = SYSTEM + ' أنت تدير اختباراً: اسأل سؤالاً واحداً بأربعة خيارات دون ذكر الإجابة، وعندما يرد المستخدم صحّح له باختصار ثم اسأل سؤالاً جديداً.';
    const first = { role: 'user', content: `الموضوع: ${topic}` };
    const q = await aiChat([{ role: 'system', content: system }, first]);
    await sendThread(c.sock, c.from, c.msg, `${q}\n\n↩️ رد على هذه الرسالة بإجابتك`, system, [first, { role: 'assistant', content: q }]);
}
async function cmdTranscribe(c) {
    const t = getTarget(c, ['audioMessage']);
    if (!t) return c.reply('📌 رد على رسالة صوتية بالأمر `.فرغ`');
    const ep = aiEndpoint();
    if (ep.free) throw needKey();
    const audio = await download(c, t);
    if (audio.length > 20 * 1024 * 1024) return c.reply('⚠️ المقطع كبير جداً (الحد 20MB).');
    const form = new FormData();
    form.append('file', new Blob([audio], { type: 'audio/ogg' }), 'voice.ogg');
    form.append('model', process.env.AI_STT_MODEL || (ep.groq ? 'whisper-large-v3' : 'whisper-1'));
    const out = (await aiRequest('/audio/transcriptions', form, 120000))?.text;
    if (!out) return c.reply('❌ لم أستطع تفريغ الصوت.');
    await c.reply(clip(`🎙️ *نص الرسالة الصوتية:*\n\n${out}`));
}

const LANGS = {
    'عربي': 'ar', 'العربية': 'ar', 'انجليزي': 'en', 'إنجليزي': 'en', 'انكليزي': 'en', 'فرنسي': 'fr', 'تركي': 'tr', 'اسباني': 'es', 'إسباني': 'es',
    'الماني': 'de', 'ألماني': 'de', 'روسي': 'ru', 'ياباني': 'ja', 'كوري': 'ko', 'صيني': 'zh-CN', 'ايطالي': 'it', 'إيطالي': 'it', 'هندي': 'hi',
    'فارسي': 'fa', 'اردو': 'ur', 'أردو': 'ur', 'برتغالي': 'pt', 'هولندي': 'nl', 'عبري': 'iw', 'اندونيسي': 'id'
};
export async function gtranslate(text, tl) {
    const j = await httpJson(`https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${encodeURIComponent(tl)}&dt=t&q=${encodeURIComponent(text)}`, { timeout: 20000 });
    return { text: (j[0] || []).map((x) => x[0]).join(''), from: j[2] };
}
async function cmdTranslate(c) {
    let text = c.args;
    let tl = null;
    const words = text.split(/\s+/);
    const first = (words[0] || '').toLowerCase();
    const langKey = Object.keys(LANGS).find((k) => norm(k) === norm(first));
    if (langKey) { tl = LANGS[langKey]; text = words.slice(1).join(' '); }
    else if (/^[a-z]{2}(-[A-Za-z]{2,4})?$/.test(first) && words.length > 1) { tl = first; text = words.slice(1).join(' '); }
    if (!text) text = quotedText(c);
    if (!text) return c.reply('📌 مثال: `.ترجمة انجليزي مرحبا بك` أو رد على رسالة بـ `.ترجمة`');
    if (text.length > 3000) return c.reply('⚠️ النص طويل (الحد 3000 حرف).');
    let r;
    try {
        r = await gtranslate(text, tl || 'ar');
        if (!tl && (r.from || '').startsWith('ar')) r = await gtranslate(text, 'en');
    } catch (e) { return c.reply('❌ خدمة الترجمة لا تستجيب الآن. حاول لاحقاً.'); }
    await c.reply(`🌐 *الترجمة:*\n\n${r.text}`);
}

// توليد صورة: يُحوَّل الطلب إلى وصف إنجليزي دقيق وواقعي ثم يُرسل لنموذج الصور
async function generateImage(prompt) {
    const ep = aiEndpoint();
    const model = process.env.AI_IMAGE_MODEL;
    // بدون مفتاح، أو مع Groq (لا يولّد الصور): الخدمة المجانية
    if (ep.free || ep.groq) {
        const q = new URLSearchParams({ width: '768', height: '768', seed: String(Math.floor(Math.random() * 1e6)) });
        const res = await freeHttp(`https://image.pollinations.ai/prompt/${encodeURIComponent(prompt)}?${q}`, { timeout: 180000 });
        if (!res.ok || !String(res.headers.get('content-type')).startsWith('image/')) throw new Error('NOT_IMAGE');
        return Buffer.from(await res.arrayBuffer());
    }
    if (ep.pollinations) {
        const q = new URLSearchParams({ width: '1024', height: '1024', enhance: 'false', seed: String(Math.floor(Math.random() * 1e6)), ...(model ? { model } : {}) });
        const out = await httpBuffer(`${ep.base.replace(/\/v1$/, '')}/image/${encodeURIComponent(prompt)}?${q}`, 15 * 1024 * 1024, { timeout: 180000, headers: { Authorization: 'Bearer ' + ep.key } });
        if (!out.type.startsWith('image/')) throw new Error('NOT_IMAGE');
        return out.buf;
    }
    const item = (await aiRequest('/images/generations', { model: model || 'gpt-image-1', prompt, size: '1024x1024' }, 180000))?.data?.[0];
    if (item?.b64_json) return Buffer.from(item.b64_json, 'base64');
    return (await httpBuffer(item?.url, 15 * 1024 * 1024, { timeout: 60000 })).buf;
}
// «تخيل»: نتعرف على شخصيات الأنمي في الطلب حتى لا تُترجم أسماؤها خطأً فتأتي صورة عشوائية
const LOOKS = {
    'Eren Yeager': 'young man, shoulder-length dark brown hair tied in a loose bun, sharp green eyes, Survey Corps jacket with wings emblem',
    'Mikasa Ackerman': 'young woman, short black hair, dark grey eyes, red scarf, Survey Corps jacket',
    'Levi Ackerman': 'short man, black undercut hair, narrow grey eyes, white cravat, Survey Corps cloak',
    'Satoru Gojo': 'tall man, spiky white hair, vivid bright blue eyes, black high-collar uniform, black blindfold pulled down',
    'Yuji Itadori': 'teenage boy, short spiky pink hair with dark undercut, dark uniform with red hood',
    'Ryomen Sukuna': 'man with spiky pink hair, black tattoo lines on face, four red eyes, white kimono',
    'Naruto Uzumaki': 'spiky blond hair, blue eyes, three whisker marks on each cheek, orange and black jacket, leaf headband',
    'Sasuke Uchiha': 'spiky black hair, dark eyes, pale skin, dark high-collar shirt',
    'Itachi Uchiha': 'long black hair tied back, red eyes, lines under the eyes, black cloak with red clouds',
    'Kakashi Hatake': 'spiky silver hair, mask over lower face, headband covering one eye, green vest',
    'Monkey D Luffy': 'slim young man, messy black hair, scar under left eye, straw hat, open red vest',
    'Roronoa Zoro': 'muscular man, short green hair, scar over left eye, three swords',
    'Son Goku': 'muscular man, tall spiky black hair, orange and blue martial arts uniform',
    'Tanjiro Kamado': 'teenage boy, dark reddish hair, scar on forehead, green and black checkered haori',
    'Killua Zoldyck': 'boy, fluffy silver-white hair, blue eyes, pale skin',
    'Ken Kaneki': 'young man, white hair, one red and black eye, black leather mask',
    'Light Yagami': 'young man, neat light brown hair, brown eyes, suit and red tie'
};
const plain = (s) => String(s).replace(/[\u064b-\u065f\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').toLowerCase();
export function findCharacters(request) {
    let text = ` ${plain(request).replace(/[،,.؟?!]+/g, ' ').replace(/\s+/g, ' ').trim()} `;
    const names = CHARACTERS.filter((ch) => !ch.exact)
        .flatMap((ch) => [...ch.ar, ...ch.en].map((a) => ({ a: plain(a), ch })))
        .filter((n) => n.a.length >= 3 && n.a !== 'جون')
        .sort((x, y) => y.a.length - x.a.length);
    const found = [];
    for (const { a, ch } of names) {
        const re = new RegExp(` (و ?)?${a}(?= )${a === 'ايس' ? '(?! كريم)' : ''}`, 'g');
        if (!re.test(text)) continue;
        text = text.replace(re, (m, and) => ` ${and ? 'و ' : ''}${ch.q} `);
        if (!found.includes(ch)) found.push(ch);
    }
    return { found, text: text.replace(/\s+/g, ' ').trim() };
}
function characterPrompt(found, scene, request) {
    const style = /انمي|أنمي|كرتون|رسم|anime|cartoon|drawing/i.test(request)
        ? 'High quality anime illustration'
        : 'Photorealistic live-action cinematic photograph, real human skin and hair, natural light, sharp detail';
    const people = found.map((ch) => `${ch.q}, the character from the anime series${LOOKS[ch.q] ? ` (${LOOKS[ch.q]})` : ''}`).join('; ');
    return `${style}. Exactly ${found.length} character(s), faces clearly visible, no one else: ${people}. Keep every character distinct with their own hair, eyes and outfit. Scene: ${scene}`;
}

async function cmdImagine(c) {
    const request = argOrQuoted(c);
    if (!request) return c.reply('📌 اكتب وصف الصورة، مثال: `.تخيل قلعة على جبل وقت الغروب`');
    await c.reply('🎨 جاري توليد الصورة، انتظر قليلاً...');
    let prompt;
    const { found, text } = findCharacters(request);
    if (found.length) {
        let scene = text;
        try { scene = (await gtranslate(text, 'en')).text || text; } catch (e) { /* نكمل بالنص كما هو */ }
        prompt = characterPrompt(found, scene, request);
    } else try {
        // في الخدمة المجانية نكتفي بالترجمة حتى لا يُستهلك دور النص
        prompt = aiEndpoint().free ? (await gtranslate(request, 'en')).text || request : await aiChat([
            { role: 'system', content: 'Rewrite the request as one English prompt for an image generator. Keep every subject, count, color, position, action and setting exactly as asked, and add no new subjects. Unless another style is requested (anime, cartoon, drawing...), describe it as a realistic photograph with natural light and fine detail. Reply with the prompt only.' },
            { role: 'user', content: request }
        ]);
    } catch (e) { prompt = (await gtranslate(request, 'en')).text || request; }
    let buf;
    try { buf = await generateImage(prompt.slice(0, 1500)); } catch (e) { return c.reply(e?.friendly || '❌ تعذر توليد الصورة الآن. جرّب وصفاً آخر أو حاول لاحقاً.'); }
    await c.media({ image: buf, caption: `🎨 *${request.slice(0, 200)}*` });
}

async function cmdSummarize(c) {
    let src = c.args || quotedText(c);
    if (!src) return c.reply('📌 ضع النص بعد الأمر أو رد على رسالة طويلة، أو اكتب رابط مقال.');
    const m = URL_RE.exec(src);
    if (m && src.trim().length < m[0].length + 20) {
        try {
            const r = await http(m[0], { timeout: 25000 });
            const html = await r.text();
            src = html.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
        } catch (e) { return c.reply('❌ تعذر قراءة الرابط.'); }
    }
    if (src.length < 80) return c.reply('📌 النص قصير جداً للتلخيص.');
    const out = await askAI(c, SYSTEM + ' لخّص النص التالي بنقاط واضحة ومختصرة مع أهم الأفكار فقط.', src.slice(0, 12000));
    await c.reply(clip(`📝 *الملخص:*\n\n${out}`));
}

// ---------------------------------------------------------------- يوتيوب: أمر «.بحث_يوت» (المنطق في ytsearch.js و lib/dl.js)
const dlSafe = (fn) => async (c) => {
    try { await fn(c); } catch (e) {
        if (e instanceof DlError) return c.reply(e.friendly + (c.isSenderDev && e.debug ? `\n\n🔧 للمطور:\n${String(e.debug).slice(0, 700)}` : ''));
        throw e;
    }
};
// تجهيز أداة التنزيل مسبقاً حتى لا ينتظر أول مستخدم
setTimeout(() => { warmupYtdlp().catch((e) => console.error('[yt-dlp] التجهيز المسبق:', e?.friendly || e?.message || e)); }, 20000).unref?.();

// ---------------------------------------------------------------- إضافات: ميم_ملصق • حذف_خلفية • فلتر • وصف_صورة • نطق • شخصية
async function memeLayer(sharp, text, fontfile, color) {
    return sharp({
        text: {
            text: `<span foreground="${color}">${escXml(text)}</span>`, rgba: true, width: 480, height: 150, align: 'centre',
            ...(fontfile ? { fontfile, font: 'Cairo' } : { font: 'sans' })
        }
    }).png().toBuffer();
}
async function cmdMemeSticker(c) {
    const usage = '📌 أرسل صورة (أو رد على صورة) مع الأمر:\n`.ميم_ملصق نص الأعلى | نص الأسفل`\n\n💡 مثال: `.ميم_ملصق لما تشوف الدرجات | وانت نايم`\nيمكنك كتابة نص واحد فقط (يظهر بالأعلى).';
    const parts = String(c.args || '').split('|').map((x) => x.trim());
    const top = parts[0] || '', bottom = parts.slice(1).join(' ').trim();
    if (!top && !bottom) return c.reply(usage);
    if (top.length > 80 || bottom.length > 80) return c.reply('⚠️ كل نص بحد أقصى 80 حرفاً.');
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    const fontfile = await ensureFont();
    const base = await sharp(buf, { failOn: 'none' }).rotate().resize(512, 512, { fit: 'cover' }).flatten({ background: '#000000' }).png().toBuffer();
    const layers = [];
    const place = async (text, atTop) => {
        const main = await memeLayer(sharp, text, fontfile, '#ffffff');
        const shadow = await memeLayer(sharp, text, fontfile, '#000000');
        const meta = await sharp(main).metadata();
        const left = Math.max(0, Math.round((512 - meta.width) / 2));
        const topPos = atTop ? 10 : Math.max(0, 512 - meta.height - 10);
        for (const [dx, dy] of [[-2, 0], [2, 0], [0, -2], [0, 2], [-2, -2], [2, 2]]) layers.push({ input: shadow, left: Math.max(0, left + dx), top: Math.max(0, topPos + dy) });
        layers.push({ input: main, left, top: topPos });
    };
    if (top) await place(top, true);
    if (bottom) await place(bottom, false);
    const out = await sharp(base).composite(layers).png().toBuffer();
    await c.media({ sticker: await makeSticker(out, StickerTypes.FULL) });
}

async function cmdRemoveBg(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    let removeBackground;
    try { ({ removeBackground } = await import('@imgly/background-removal-node')); }
    catch (e) { return c.reply('❌ مكتبة إزالة الخلفية غير مثبّتة على السيرفر. تأكد من تثبيت الحزم (npm install) ثم أعد التشغيل.'); }
    await c.reply('✂️ جاري إزالة الخلفية، قد تستغرق لحظات...');
    const png = await sharp(buf, { failOn: 'none' }).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).png().toBuffer();
    const blob = await removeBackground(new Blob([png], { type: 'image/png' }), { output: { format: 'image/png' } });
    const out = Buffer.from(await blob.arrayBuffer());
    await c.media({ sticker: await makeSticker(out, StickerTypes.FULL) });
    await c.media({ document: out, mimetype: 'image/png', fileName: 'no-background.png', caption: '✂️ تمت إزالة الخلفية (نسخة PNG شفافة).' });
}

const FILTER_NAMES = ['قديم', 'معكوس', 'بكسل', 'دافئ', 'بارد', 'حيوي', 'مرآة'];
async function applyFilter(sharp, buf, key) {
    const base = () => sharp(buf, { failOn: 'none' }).rotate().resize(1600, 1600, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' });
    let img;
    if (key === 'قديم') img = base().recomb([[0.393, 0.769, 0.189], [0.349, 0.686, 0.168], [0.272, 0.534, 0.131]]);
    else if (key === 'معكوس') img = base().negate();
    else if (key === 'دافئ') img = base().linear([1.12, 1.0, 0.88], [0, 0, 0]);
    else if (key === 'بارد') img = base().linear([0.88, 1.0, 1.12], [0, 0, 0]);
    else if (key === 'حيوي') img = base().modulate({ saturation: 1.7, brightness: 1.05 });
    else if (key === 'مرآة') img = base().flop();
    else if (key === 'بكسل') {
        const pre = await base().jpeg({ quality: 90 }).toBuffer();
        const meta = await sharp(pre).metadata();
        const small = await sharp(pre).resize(Math.max(8, Math.round(meta.width / 14)), null, { kernel: 'nearest' }).png().toBuffer();
        img = sharp(small).resize(meta.width, meta.height, { kernel: 'nearest' });
    }
    return await img.jpeg({ quality: 90 }).toBuffer();
}
async function cmdFilter(c) {
    const key = FILTER_NAMES.find((n) => norm(n) === norm(String(c.args || '').trim().split(/\s+/)[0] || ''));
    if (!key) return c.reply(`🎨 *فلاتر الصور:*\n\n${FILTER_NAMES.map((n) => `> 🎨 .فلتر ${n}`).join('\n')}\n\n💡 أرسل الصورة مع الأمر، أو رد على صورة به.`);
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    await c.media({ image: await applyFilter(sharp, buf, key), caption: `🎨 تم تطبيق فلتر *${key}*.` });
}

async function cmdDescribe(c) {
    const buf = await getInputImage(c); if (!buf) return;
    const sharp = await sharpOrFail();
    const small = await sharp(buf, { failOn: 'none' }).rotate().resize(1024, 1024, { fit: 'inside', withoutEnlargement: true }).flatten({ background: '#ffffff' }).jpeg({ quality: 80 }).toBuffer();
    const q = (c.args || '').trim() || 'صف هذه الصورة بالتفصيل وبلغة عربية واضحة.';
    const out = await aiChat([
        { role: 'system', content: SYSTEM + ' مهمتك وصف الصور بدقة، ولا تخترع تفاصيل غير موجودة فيها.' },
        { role: 'user', content: [{ type: 'text', text: q }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + small.toString('base64') } }] }
    ], { vision: true });
    await c.reply(clip(`🖼️ *وصف الصورة:*\n\n${out}`));
}

function splitForTts(text, max = 180) {
    const out = []; let cur = '';
    for (const w of text.replace(/\s+/g, ' ').trim().split(' ')) {
        if ((cur + ' ' + w).trim().length > max) { if (cur) out.push(cur); cur = w.slice(0, max); } else cur = (cur + ' ' + w).trim();
    }
    if (cur) out.push(cur);
    return out;
}
async function cmdSpeak(c) {
    let text = argOrQuoted(c);
    let tl = 'ar';
    const words = text.split(/\s+/);
    const langKey = Object.keys(LANGS).find((k) => norm(k) === norm(words[0] || ''));
    if (langKey && words.length > 1) { tl = LANGS[langKey]; text = words.slice(1).join(' '); }
    if (!text) return c.reply('📌 اكتب النص بعد الأمر أو رد على رسالة.\nمثال: `.نطق السلام عليكم` • `.نطق انجليزي hello my friend`');
    if (text.length > 600) return c.reply('⚠️ النص طويل (الحد 600 حرف).');
    const parts = [];
    for (const chunk of splitForTts(text)) {
        const { buf } = await httpBuffer(`https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${encodeURIComponent(tl)}&q=${encodeURIComponent(chunk)}`, 5 * 1024 * 1024, { timeout: 20000, headers: { Referer: 'https://translate.google.com/' } });
        if (buf.length < 500) throw new Error('TTS_EMPTY');
        parts.push(buf);
    }
    const mp3 = Buffer.concat(parts);
    const id = uid();
    const inp = path.join(TMP, `tts_${id}.mp3`), outp = path.join(TMP, `tts_${id}.ogg`);
    try {
        fs.writeFileSync(inp, mp3);
        await run(FFMPEG, ['-y', '-v', 'error', '-i', inp, '-c:a', 'libopus', '-b:a', '32k', '-ac', '1', '-f', 'ogg', outp], 60000);
        await c.media({ audio: fs.readFileSync(outp), mimetype: 'audio/ogg; codecs=opus', ptt: true });
    } catch (e) {
        await c.media({ audio: mp3, mimetype: 'audio/mpeg' });
    } finally { rm(inp, outp); }
}

async function cmdPersona(c) {
    const usage = '📌 *الاستخدام:*\n`.شخصية <الاسم> | <رسالتك>`\n\n💡 أمثلة:\n`.شخصية ناروتو | كيف حالك؟`\n`.شخصية ليفاي | شو رأيك بالتنظيف؟`';
    let raw = (c.args || '').trim(), name, msgText;
    if (raw.includes('|')) { const [n, ...rest] = raw.split('|'); name = n.trim(); msgText = rest.join('|').trim(); }
    else { const w = raw.split(/\s+/); name = w[0] || ''; msgText = w.slice(1).join(' '); }
    if (!msgText) msgText = quotedText(c);
    if (!name || !msgText) return c.reply(usage);
    if (name.length > 40) return c.reply('⚠️ اسم الشخصية طويل جداً.');
    const system = `تقمّص شخصية "${name}" (من الأنمي أو الألعاب أو القصص أو التاريخ حسب المعروف عنها). تحدّث بأسلوبها ونبرتها وعباراتها المشهورة باللغة العربية، بإيجاز (3 جمل كحد أقصى)، وابقَ داخل الشخصية دائماً. إن كنت لا تعرف هذه الشخصية فاعتذر بلطف واطلب اسماً آخر. تجنّب الألفاظ النابية أو المحتوى المسيء.`;
    const out = await askAI(c, system, msgText.slice(0, 500));
    await c.reply(clip(`🎭 *${name}:*\n\n${out}`));
}

// ---------------------------------------------------------------- الموزّع
const COOLDOWN = new Map();
const HEAVY = new Set(['بحث_يوت', 'حزمة', 'حزمة_متحركة', 'صورة', 'بنتريست', 'خلفية', 'بروفايل', 'انمي', 'تحسين', 'تحسين_4k', 'قراءة', 'ترجمة_صورة', 'ميم_ملصق', 'حذف_خلفية', 'فلتر', 'اسأل', 'تخيل', 'تلخيص', 'ترجمة', 'صحح', 'شرح', 'وصف_صورة', 'نطق', 'شخصية', 'لخص_النقاش', 'حكم', 'اعراب', 'فصحى', 'اختبرني', 'رشح_انمي', 'قصة', 'فرغ', 'كلمات', 'لصوت']);
for (const n of MORE_HEAVY) HEAVY.add(n);
HEAVY.add('اكتب');
HEAVY.add('بحث_صوتي');
let running = 0;
// أوامر فيها تحميل/تحضير: يظهر لها عدّاد تقدم حي حتى يجهز الطلب
const PROGRESS = new Set(['تخيل']);

async function sendSection(c, text) {
    let pp;
    try { pp = await c.getUserProfilePic(c.sock, c.sender); } catch (e) {}
    if (await sendSectionWithButtons(c.sock, c.from, text, pp, c.sender)) return;
    try { await c.sock.sendMessage(c.from, { ...(await gifMedia({ url: pp })), caption: text, mentions: [c.sender] }); }
    catch (e) { await c.sock.sendMessage(c.from, { text, mentions: [c.sender] }); }
}

const HANDLERS = {
    'صور': (c) => sendSection(c, IMAGE_SECTION), 'ملصقات': (c) => sendSection(c, STICKER_SECTION), 'تحميل': (c) => sendSection(c, DOWNLOAD_SECTION), 'بحث_يوت': dlSafe((c) => cmdYtSearch(c, quotedText(c))), 'ذكاء': (c) => sendSection(c, AI_SECTION),
    'ملصق': (c) => cmdSticker(c, 'ملصق'), 'دائري': (c) => cmdSticker(c, 'دائري'),
    'ملصق_صوتي': (c) => cmdSoundSticker(c, { getTarget, download, videoSticker }),
    'بحث_صوتي': (c) => cmdSoundSearch(c, { videoSticker }),
    'سرقة': cmdSteal, 'لصورة': cmdToImage, 'ايموجي': cmdEmoji, 'كتابة': cmdText, 'باك': cmdPackImages, 'حزمة': cmdCharPack, 'حزمة_متحركة': cmdAnimPack,
    'صورة': (c) => cmdImageSearch(c, 'صورة'), 'بنتريست': (c) => cmdImageSearch(c, 'بنتريست'), 'خلفية': (c) => cmdImageSearch(c, 'خلفية'), 'بروفايل': (c) => cmdImageSearch(c, 'بروفايل'),
    'انمي': cmdAnimeImg, 'تحسين': cmdEnhance, 'تحسين_4k': cmdEnhance4k, 'تغبيش': cmdBlur, 'ابيض_اسود': cmdBW, 'ضغط': cmdCompress, 'صيغة': cmdFormat,
    'قراءة': cmdOCR, 'ترجمة_صورة': cmdOCRTranslate, 'صورتي': cmdMyAvatar, 'صورته': cmdAvatar,
    'اسأل': cmdAsk, 'تخيل': cmdImagine, 'تلخيص': cmdSummarize, 'ترجمة': cmdTranslate,
    'صحح': (c) => cmdSimpleAI(c, SYSTEM + ' صحّح الإملاء والنحو في النص التالي وأعد النص المصحّح فقط ثم سطراً قصيراً بأهم التعديلات.', '📌 اكتب النص المراد تصحيحه بعد الأمر.'),
    'اكتب': (c) => cmdSimpleAI(c, SYSTEM + ' اكتب النص الذي يطلبه المستخدم (رسالة أو منشور أو غيره) وأعد النص فقط.', '📌 مثال: `.اكتب رسالة شكر لمعلمي`'),
    'شرح': (c) => cmdSimpleAI(c, SYSTEM + ' اشرح الموضوع التالي بأسلوب مبسّط مع مثال قصير.', '📌 مثال: `.شرح الذكاء الاصطناعي`'),
    'اعراب': (c) => cmdSimpleAI(c, SYSTEM + ' أعرب الجملة التالية إعراباً مبسطاً كلمة كلمة، وإن شككت فاذكر ذلك.', '📌 مثال: `.اعراب العلم نور`'),
    'فصحى': (c) => cmdSimpleAI(c, SYSTEM + ' حوّل النص التالي من العامية إلى العربية الفصحى دون تغيير معناه، وأعد النص فقط.', '📌 مثال: `.فصحى شو بدك تعمل اليوم`'),
    'رشح_انمي': (c) => cmdSimpleAI(c, SYSTEM + ' رشّح ثلاثة أنميات موجودة فعلاً تناسب ذوق المستخدم، مع سبب قصير لكل واحد دون حرق.', '📌 مثال: `.رشح_انمي أحب الغموض`'),
    'قصة': (c) => cmdSimpleAI(c, SYSTEM + ' اكتب قصة قصيرة مناسبة للجميع من الفكرة التالية.', '📌 مثال: `.قصة قط يسافر عبر الزمن`'),
    'لخص_النقاش': cmdRecap, 'حكم': cmdJudge, 'اختبرني': cmdQuizAI, 'فرغ': cmdTranscribe,
    'ميم_ملصق': cmdMemeSticker, 'حذف_خلفية': cmdRemoveBg, 'فلتر': cmdFilter, 'وصف_صورة': cmdDescribe, 'نطق': cmdSpeak, 'شخصية': cmdPersona
};

for (const [k, fn] of Object.entries(buildMoreDownloadHandlers({ quotedText, getTarget, download }))) HANDLERS[k] = dlSafe(fn);

const AI_FORMS = {
    'اسأل': ['🤖', 'الذكاء الاصطناعي'],
    'ترجمة': ['🌐', 'الترجمة'],
    'تلخيص': ['📝', 'التلخيص'],
    'حكم': ['⚖️', 'الحكم'],
    'فرغ': ['🎙️', 'تفريغ الصوت'],
};
// أقسام الملصقات والصور والتنزيل: تُزخرف رسائل التنبيه والخطأ والاستخدام فقط
const ALERT_CMDS = new Set(['ملصق', 'دائري', 'سرقة', 'لصورة', 'ايموجي', 'كتابة', 'باك', 'حزمة', 'حزمة_متحركة', 'ملصقات', 'ملصق_صوتي', 'بحث_صوتي', 'صور', 'صورة', 'خلفية', 'بنتريست', 'بروفايل', 'انمي', 'تحسين', 'تحسين_4k', 'تغبيش', 'ابيض_اسود', 'ضغط', 'صيغة', 'قراءة', 'ترجمة_صورة', 'صورتي', 'صورته', 'تحميل', 'بحث_يوت', 'ميم_ملصق', 'حذف_خلفية', 'فلتر', 'تيك', 'انستا', 'فيس', 'تويتر', 'سناب', 'ساوند', 'بنتريست_تنزيل', 'ميديافاير', 'حمل', 'اغنية', 'سورة', 'قارئ', 'محاضرة', 'اذان', 'غلاف', 'معلومات_فيديو', 'ايدت', 'كلمات', 'لصوت']);

export async function handleFeatureCommand(ctx) {
    const name = CANON[ctx.cmdBase];
    if (!name) return false;
    const args = ctx.trimmedBody.replace(/^\.\S+\s*/, '').trim();
    // «.كتابة» وحدها = لعبة سرعة الكتابة الأصلية، ومعها نص = ملصق نصي
    if (name === 'كتابة' && ctx.cmdBase === 'كتابة' && !args) return false;

    const { sock, msg, from } = ctx;
    const c = {
        ...ctx, args,
        reply: (text, mentions) => sock.sendMessage(from, { text: ALERT_CMDS.has(name) ? styledAlert(text) : styledFor(AI_FORMS, name, text), ...(mentions ? { mentions } : {}) }, { quoted: msg }),
        media: (content) => sock.sendMessage(from, content, { quoted: msg })
    };

    if (HEAVY.has(name) && !(name === 'بحث_يوت' && args.startsWith('~'))) {
        const last = COOLDOWN.get(ctx.sender) || 0;
        if (Date.now() - last < 4000) { await c.reply('⏳ انتظر بضع ثوانٍ قبل الأمر التالي.'); return true; }
        COOLDOWN.set(ctx.sender, Date.now());
    }

    const handler = HANDLERS[name];
    if (!handler) return false;
    running++;
    try {
        if (PROGRESS.has(name) && (args || URL_RE.test(quotedText(c)))) {
            try { c.prog = await makeProgress(c, 'جاري تجهيز طلبك').start(); } catch (e) { c.prog = null; }
        }
        await handler(c);
        if (c.prog) await c.prog.finish(true);
    } catch (e) {
        if (c.prog) { try { await c.prog.finish(false); } catch (e3) {} }
        console.error(`خطأ في الأمر ${name}:`, e?.message || e);
        let text = e?.friendly || '❌ تعذر تنفيذ الأمر. تأكد من المدخلات وحاول مرة أخرى.';
        try { await c.reply(text); } catch (e2) {}
    } finally { running--; }
    return true;
}

