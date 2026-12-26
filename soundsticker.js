// الملصقات الصوتية: .ملصق_صوتي
// مكتبة Baileys الحالية لا تعرف هذا النوع بعد، لذلك نضيف حقوله يدوياً عند ترميز الرسالة.
// البنية: Message(134) → FutureProofMessage.message(1) → stickerMessage(26) → audioMessage(26) مع streamingSidecar
import { heavy } from './lib/limit.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import * as BaileysNs from '@whiskeysockets/baileys';
import { tiktokSearch, getEditBuf } from './moredl.js';
import { searchVideos } from './lib/dl.js';

// نجرب أكثر من نسخة ffmpeg حتى لا يتوقف الأمر بسبب نسخة ناقصة أو مسار خاطئ
// ffmpeg-static نسخة مرفقة مع المشروع تُستعمل إذا لم يوجد ffmpeg صالح على السيرفر
const BUNDLED_FFMPEG = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
const FFMPEGS = [...new Set([process.env.FFMPEG_PATH, fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null, 'ffmpeg', BUNDLED_FFMPEG].filter(Boolean))];
const MAX_SEC = 10;          // أقصى مدة للفيديو
const MAX_STICKER = 500000;  // أقصى حجم للملصق المتحرك
const lib = (name) => BaileysNs[name] || BaileysNs.default?.[name];
const SOUNDS = new WeakMap(); // mediaKey للملصق -> audioMessage

export function patchProto(proto = lib('proto')) {
    const Message = proto?.Message;
    if (!Message || Message.encode.soundPatched) return;
    const original = Message.encode;
    const encode = function (message, writer) {
        const sticker = message?.stickerMessage;
        const audio = sticker?.mediaKey && SOUNDS.get(sticker.mediaKey);
        if (!audio) return original.call(this, message, writer);
        const w = original.call(this, { ...message, stickerMessage: null }, writer);
        w.uint32((134 << 3) | 2).fork();   // غلاف الملصق الصوتي
        w.uint32((1 << 3) | 2).fork();     // الرسالة داخل الغلاف
        w.uint32((26 << 3) | 2).fork();    // stickerMessage
        proto.Message.StickerMessage.encode(sticker, w);
        w.uint32((24 << 3) | 0).uint32(0);
        w.uint32((26 << 3) | 2).bytes(proto.Message.AudioMessage.encode(audio).finish());
        w.ldelim();
        w.ldelim();
        w.ldelim();
        return w;
    };
    encode.soundPatched = true;
    Message.encode = encode;
}

// بصمات تشغيل الصوت: واتساب لا يشغّل صوت الملصق بدونها، و Baileys لا يولّدها.
// HMAC لكل 64KB من (IV + الملف المشفّر) مع تداخل 16 بايت، ويؤخذ أول 10 بايت
export function streamingSidecar(audio, mediaKey) {
    const keys = Buffer.from(crypto.hkdfSync('sha256', mediaKey, Buffer.alloc(32), 'WhatsApp Audio Keys', 112));
    const iv = keys.subarray(0, 16);
    const cipher = crypto.createCipheriv('aes-256-cbc', keys.subarray(16, 48), iv);
    const data = Buffer.concat([iv, cipher.update(audio), cipher.final()]);
    const parts = [];
    for (let i = 0; i < data.length - 16; i += 65536) {
        parts.push(crypto.createHmac('sha256', keys.subarray(48, 80)).update(data.subarray(i, i + 65536 + 16)).digest().subarray(0, 10));
    }
    return Buffer.concat(parts);
}

const runFfmpeg = (bin, args) => heavy(() => new Promise((resolve, reject) => {
    execFile(bin, ['-y', '-v', 'error', ...args], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }, (err, out, stderr) => {
        if (err) { err.message = `${bin}: ${String(stderr || err.message).slice(-300)}`; return reject(err); }
        resolve();
    });
}));
async function ffmpeg(args) {
    let last;
    for (const bin of FFMPEGS) {
        try { return await runFfmpeg(bin, args); } catch (e) { last = e; }
    }
    throw last;
}

// المدة الحقيقية للفيديو ووجود مسار صوتي فيه (ffmpeg -i يطبع المعلومات ثم يخرج بخطأ، وهذا متوقع)
async function probe(input) {
    for (const bin of FFMPEGS) {
        const info = await new Promise((resolve) => execFile(bin, ['-hide_banner', '-i', input], { timeout: 30000 }, (e, o, stderr) => resolve(String(stderr || ''))));
        const d = info.match(/Duration: (\d+):(\d+):([\d.]+)/);
        if (d) return { seconds: d[1] * 3600 + d[2] * 60 + Number(d[3]), hasAudio: /Stream #\S+.*?: Audio:/.test(info) };
    }
    throw new Error('تعذر قراءة الفيديو');
}

// الصوت الأصلي بصيغة Ogg/Opus التي يشغّلها واتساب، مع الحفاظ على توقيته بالنسبة للصورة
async function extractAudio(input) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd_'));
    const sound = path.join(dir, 'a.ogg');
    const base = ['-i', input, '-t', String(MAX_SEC), '-vn', '-map', '0:a:0', '-af', 'aresample=async=1:first_pts=0', '-b:a', '48k', '-ar', '48000', '-ac', '1', '-f', 'ogg'];
    try {
        try { await ffmpeg([...base, '-c:a', 'libopus', sound]); }
        catch (e) { await ffmpeg([...base, '-c:a', 'opus', '-strict', '-2', '-ac', '2', sound]); }
        return fs.readFileSync(sound);
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function sendSoundSticker(c, { sticker, audio, mimetype, seconds }, quoted) {
    patchProto();
    const upload = c.sock.waUploadToServer;
    const { stickerMessage } = await lib('prepareWAMessageMedia')({ sticker, isAnimated: true, width: 512, height: 512 }, { upload });
    const { audioMessage } = await lib('prepareWAMessageMedia')({ audio, mimetype, ptt: false, seconds }, { upload });
    try {
        const sharp = (await import('sharp')).default;
        stickerMessage.pngThumbnail = await sharp(sticker).resize(96, 96, { fit: 'contain', background: { r: 0, g: 0, b: 0, alpha: 0 } }).png().toBuffer();
    } catch (e) { console.error('[ملصق_صوتي] المصغرة:', e?.message || e); }
    audioMessage.streamingSidecar = streamingSidecar(audio, Buffer.from(audioMessage.mediaKey));
    const full = lib('generateWAMessageFromContent')(c.from, { stickerMessage }, { userJid: c.sock.user.id, ...(quoted ? { quoted } : {}) });
    SOUNDS.set(full.message.stickerMessage.mediaKey, audioMessage);
    await c.sock.relayMessage(c.from, full.message, { messageId: full.key.id });
}

export async function cmdSoundSticker(c, { getTarget, download, videoSticker }) {
    const t = getTarget(c, ['videoMessage', 'documentMessage']);
    if (!t || (t.kind === 'documentMessage' && !/^video\//.test(t.node.mimetype || ''))) return c.reply('📌 أرسل فيديو مع الأمر، أو رد على فيديو بالأمر `.ملصق_صوتي`');
    const tooLong = '⚠️ الفيديو أطول من 10 ثوانٍ. اقصّه ثم أعد المحاولة.';
    if ((t.node.seconds || 0) > MAX_SEC) return c.reply(tooLong);
    const input = path.join(os.tmpdir(), `snd_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    try {
        const video = await download(c, t);
        fs.writeFileSync(input, video);
        const { seconds, hasAudio } = await probe(input);
        if (seconds > MAX_SEC + 0.5) return await c.reply(tooLong); // هامش لكسور الثانية
        if (!hasAudio) return await c.reply('🔇 هذا الفيديو لا يحتوي على صوت، لا يمكن تحويله إلى ملصق صوتي.');
        const audio = await extractAudio(input);
        const sticker = await videoSticker(video, MAX_STICKER);
        await sendSoundSticker(c, { sticker, audio, mimetype: 'audio/ogg; codecs=opus', seconds: Math.max(1, Math.round(Math.min(seconds, MAX_SEC))) }, c.msg);
    } catch (e) {
        console.error('[ملصق_صوتي]', e?.message || e);
        await c.reply('❌ تعذر تحويل الفيديو إلى ملصق صوتي. جرّب فيديو آخر أو أقصر.');
    } finally { fs.rmSync(input, { force: true }); }
}

// ترجمة اسم الشخصية للإنجليزية (نتائجها أكثر بكثير)، وعند الفشل نرجع نصاً فارغاً
async function englishName(name) {
    if (!/[\u0600-\u06FF]/.test(name)) return '';
    try {
        const res = await fetch('https://translate.googleapis.com/translate_a/single?client=gtx&sl=ar&tl=en&dt=t&q=' + encodeURIComponent(name), { signal: AbortSignal.timeout(15000) });
        const j = await res.json();
        return String((j?.[0] || []).map((x) => x?.[0] || '').join('')).trim();
    } catch (e) { return ''; }
}

// بحث الهاشتاق في tikwm: مسار مختلف عن البحث العادي الذي يُحجب أحياناً على السيرفرات
async function hashtagSearch(word, notes) {
    const host = 'https://www.tikwm.com';
    const abs = (u) => (String(u || '').startsWith('/') ? host + u : String(u || ''));
    const get = async (p, params) => {
        const res = await fetch(`${host}${p}?${new URLSearchParams(params)}`, { signal: AbortSignal.timeout(25000), headers: { 'User-Agent': 'Mozilla/5.0 (Linux; Android 13)', Accept: 'application/json', Referer: host + '/' } });
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
    };
    try {
        const tag = word.replace(/[^\p{L}\p{N}_]/gu, '');
        if (!tag) return [];
        const found = await get('/api/challenge/search', { keywords: tag, count: '5', cursor: '0' });
        const id = found?.data?.challenge_list?.[0]?.id;
        if (!id) { notes.push(`هاشتاق ${tag}: لا يوجد`); return []; }
        await new Promise((r) => setTimeout(r, 1300)); // tikwm يسمح بطلب تقريباً كل ثانية
        const posts = await get('/api/challenge/posts', { challenge_id: id, count: '20', cursor: '0' });
        return (posts?.data?.videos || []).map((v) => {
            const vid = String(v.video_id || v.id || ''), user = String(v.author?.unique_id || '');
            return { id: vid, title: String(v.title || ''), duration: Number(v.duration || 0), play: abs(v.play || v.hdplay), url: user && vid ? `https://www.tiktok.com/@${user}/video/${vid}` : '' };
        });
    } catch (e) { notes.push(`هاشتاق: ${String(e?.message || e).slice(0, 80)}`); return []; }
}

// مقاطع قصيرة من يوتيوب (نفس محرّك .بحث_يوت)
async function shortsSearch(query, notes) {
    try {
        const items = await searchVideos(`${query} shorts`, 10);
        return items.filter((i) => !i.live && i.duration >= 2 && i.duration <= 60)
            .map((i) => ({ id: i.id, title: String(i.title || ''), duration: i.duration, yt: true }));
    } catch (e) { notes.push('يوتيوب: ' + String(e?.friendly || e?.message || e).slice(0, 80)); return []; }
}

// .بحث_صوتي <الاسم> : يبحث في تيك توك ثم يوتيوب عن مقطع قصير فيه صوت ويرسله ملصقاً صوتياً واحداً
export async function cmdSoundSearch(c, { videoSticker }) {
    const name = String(c.args || '').replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return c.reply('📌 الاستخدام: `.بحث_صوتي <اسم الشخصية>`\nمثال: `.بحث_صوتي غوجو`');
    await c.reply(`🔎 جاري البحث عن ملصق صوتي لـ «${name}»...`);

    const notes = [];
    const en = await englishName(name);
    const words = [...new Set([en, name].filter(Boolean))];
    // المصادر بالترتيب، ولا ننتقل للتالي إلا إذا لم ينجح ما قبله
    const sources = [
        () => tiktokSearch(`${name} صوت`, notes),
        ...words.map((w) => () => tiktokSearch(w, notes)),
        ...words.map((w) => () => hashtagSearch(w, notes)),
        ...words.map((w) => () => shortsSearch(w, notes))
    ];
    // الأولوية: العنوان المطابق للاسم ثم المقطع القصير
    const match = (v) => (words.some((w) => v.title.toLowerCase().includes(w.toLowerCase())) ? 1 : 0);
    const short = (v) => (v.duration && v.duration <= 15 ? 1 : 0);
    const tried = new Set();

    let found = null;
    for (const source of sources) {
        let list = [];
        try { list = await source(); } catch (e) { notes.push(String(e?.message || e).slice(0, 120)); }
        list = list.filter((v) => v.id && !tried.has(v.id));
        list.sort((a, b) => (match(b) - match(a)) || (short(b) - short(a)));
        for (const v of list.slice(0, 4)) {
            tried.add(v.id);
            const input = path.join(os.tmpdir(), `snd_s_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
            try {
                const video = await getEditBuf(v, notes);
                if (!video) continue;
                fs.writeFileSync(input, video);
                const { seconds, hasAudio } = await probe(input);
                if (!hasAudio) continue;
                const audio = await extractAudio(input);
                const sticker = await videoSticker(video, MAX_STICKER);
                if (!sticker.includes('ANMF')) continue; // بلا حركة
                found = { sticker, audio, mimetype: 'audio/ogg; codecs=opus', seconds: Math.max(1, Math.round(Math.min(seconds, MAX_SEC))) };
                break;
            } catch (e) { notes.push(String(e?.message || e).slice(0, 120)); }
            finally { fs.rmSync(input, { force: true }); }
        }
        if (found) break;
    }

    if (!found) {
        console.error('[بحث_صوتي]', notes.join(' | '));
        return c.reply(`❌ لا يتوفر ملصق صوتي لـ «${name}».`);
    }
    await sendSoundSticker(c, found, c.msg);
}
