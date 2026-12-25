// الملصقات الصوتية: .ملصق_صوتي و .بحث_صوتي
// مكتبة Baileys الحالية لا تعرف هذا النوع بعد، لذلك نضيف حقوله يدوياً عند ترميز الرسالة.
// البنية: Message(134) → FutureProofMessage.message(1) → stickerMessage(26) → audioMessage(26) مع streamingSidecar
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import * as BaileysNs from '@whiskeysockets/baileys';
import { searchVideos, downloadYt, withSlot } from './lib/dl.js';
import { tiktokSearch, getEditBuf } from './moredl.js';

// نجرب أكثر من نسخة ffmpeg حتى لا يتوقف الأمر بسبب نسخة ناقصة أو مسار خاطئ
// ffmpeg-static نسخة مرفقة مع المشروع تُستعمل إذا لم يوجد ffmpeg صالح على السيرفر
const BUNDLED_FFMPEG = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
const FFMPEGS = [...new Set([process.env.FFMPEG_PATH, fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null, 'ffmpeg', BUNDLED_FFMPEG].filter(Boolean))];
const CLIP_SEC = 5;          // مدة الملصق الصوتي المصنوع من فيديو
const PACK_SIZE = 30;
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

const runFfmpeg = (bin, args) => new Promise((resolve, reject) => {
    execFile(bin, ['-y', '-v', 'error', ...args], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }, (err, out, stderr) => {
        if (err) { err.message = `${bin}: ${String(stderr || err.message).slice(-300)}`; return reject(err); }
        resolve();
    });
});
async function ffmpeg(args) {
    let last;
    for (const bin of FFMPEGS) {
        try { return await runFfmpeg(bin, args); } catch (e) { last = e; }
    }
    throw last;
}

// صيغ الصوت التي يقبلها واتساب، نجربها بالترتيب
const SOUND_FORMATS = [
    { file: 'a.ogg', mimetype: 'audio/ogg; codecs=opus', args: ['-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1', '-f', 'ogg'] },
    { file: 'b.ogg', mimetype: 'audio/ogg; codecs=opus', args: ['-c:a', 'opus', '-strict', '-2', '-b:a', '48k', '-ar', '48000', '-ac', '2', '-f', 'ogg'] },
    { file: 'a.m4a', mimetype: 'audio/mp4', args: ['-c:a', 'aac', '-b:a', '64k', '-ar', '44100', '-ac', '1', '-f', 'mp4'] }
];

// يقص مقطعاً من الفيديو ويرجع (ملصقاً متحركاً + صوته) أو null إذا لم يكن فيه صوت
async function buildClip(input, start, makeSticker, seconds = CLIP_SEC) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd_'));
    const video = path.join(dir, 'v.mp4');
    try {
        const cut = ['-ss', String(start), '-t', String(seconds), '-i', input];
        let audio, mimetype;
        for (const f of SOUND_FORMATS) {
            const sound = path.join(dir, f.file);
            try {
                await ffmpeg([...cut, '-vn', '-map', '0:a:0', ...f.args, sound]);
                const data = fs.readFileSync(sound);
                if (data.length > 500) { audio = data; mimetype = f.mimetype; break; }
            } catch (e) { console.error('[ملصق_صوتي] الصوت:', e?.message || e); }
        }
        if (!audio) return null;
        const scale = 'fps=10,scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2';
        try { await ffmpeg([...cut, '-an', '-vf', scale, '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]); }
        catch (e) { await ffmpeg([...cut, '-an', '-vf', scale, '-c:v', 'mpeg4', '-pix_fmt', 'yuv420p', video]); }
        const clip = fs.readFileSync(video);
        let sticker = await makeSticker(clip, 40);
        if (sticker.length > 1000000) sticker = await makeSticker(clip, 10);
        // المقاطع الطويلة قد تتجاوز حجم الملصق المسموح: نقلل عدد الإطارات
        if (sticker.length > 1000000) {
            await ffmpeg([...cut, '-an', '-vf', scale.replace('fps=10', 'fps=5').replace(/512:512/, '384:384'), '-pix_fmt', 'yuv420p', video]);
            sticker = await makeSticker(fs.readFileSync(video), 10);
        }
        return { sticker, audio, mimetype, seconds };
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
    } catch (e) { console.error('[بحث_صوتي] المصغرة:', e?.message || e); }
    audioMessage.streamingSidecar = streamingSidecar(audio, Buffer.from(audioMessage.mediaKey));
    const full = lib('generateWAMessageFromContent')(c.from, { stickerMessage }, { userJid: c.sock.user.id, ...(quoted ? { quoted } : {}) });
    SOUNDS.set(full.message.stickerMessage.mediaKey, audioMessage);
    await c.sock.relayMessage(c.from, full.message, { messageId: full.key.id });
}

export async function cmdSoundSticker(c, { getTarget, download, makeSticker }) {
    const t = getTarget(c, ['videoMessage', 'documentMessage']);
    if (!t || (t.kind === 'documentMessage' && !/^video\//.test(t.node.mimetype || ''))) return c.reply('📌 أرسل فيديو مع الأمر، أو رد على فيديو بالأمر `.ملصق_صوتي`');
    const input = path.join(os.tmpdir(), `snd_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    try {
        fs.writeFileSync(input, await download(c, t));
        const clip = await buildClip(input, 0, makeSticker, 10);
        if (!clip) return c.reply('❌ تعذر استخراج الصوت، تأكد أن الفيديو فيه صوت.');
        await sendSoundSticker(c, clip, c.msg);
    } finally { fs.rmSync(input, { force: true }); }
}

export async function cmdSoundPack(c, { makeSticker, translate, busy }) {
    const name = c.args.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return c.reply('📌 اكتب اسم الشخصية بعد الأمر.\nمثال: `.بحث_صوتي ايرين`');
    if (busy.has(c.from)) return c.reply('⏳ توجد حزمة قيد الإرسال في هذه المحادثة، انتظر حتى تنتهي.');
    busy.add(c.from);
    try {
        await c.reply(`╭━━━〔 🔊 〕━━━╮\n『 ${name} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n〔 🔎 〕 جاري تجهيز الحزمة الصوتية...`);
        let keyword = name;
        if (/[\u0600-\u06FF]/.test(name)) {
            try { keyword = (await translate(name, 'en')).text.trim() || name; } catch (e) { /* نكمل بالاسم الأصلي */ }
        }
        const videos = new Map();
        for (const q of [`${keyword} voice lines shorts`, `${keyword} best moments shorts`]) {
            try {
                for (const v of await searchVideos(q, 10)) if (v.duration >= CLIP_SEC && v.duration <= 180) videos.set(v.id, v);
            } catch (e) { console.error('[بحث_صوتي] البحث:', e?.message || e); }
        }
        // نجهز كل الملصقات أولاً ثم نرسلها معاً دفعة واحدة
        const clips = [];
        const cutClips = async (buffer, duration) => {
            const input = path.join(os.tmpdir(), `snd_src_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.mp4`);
            try {
                fs.writeFileSync(input, buffer);
                // حتى 3 مقاطع غير متداخلة من الفيديو الواحد
                const count = Math.max(1, Math.min(3, Math.floor(duration / CLIP_SEC)));
                for (let i = 0; i < count && clips.length < PACK_SIZE; i++) {
                    const clip = await buildClip(input, Math.floor((duration / count) * i), makeSticker);
                    if (!clip) break;
                    clips.push(clip);
                }
            } finally { fs.rmSync(input, { force: true }); }
        };
        for (const v of videos.values()) {
            if (clips.length >= PACK_SIZE) break;
            try { await cutClips((await withSlot(() => downloadYt(v.id, '360'))).buffer, v.duration); }
            catch (e) { console.error('[بحث_صوتي]', v.id, e?.message || e); }
        }
        // مصدر احتياطي إذا حجب يوتيوب السيرفر أو لم تكفِ النتائج: تيك توك
        for (const q of [`${keyword} edit`, `${keyword} voice`, `${keyword} anime`]) {
            if (clips.length >= PACK_SIZE) break;
            const notes = [];
            let found = [];
            try { found = await tiktokSearch(q, notes); } catch (e) { console.error('[بحث_صوتي] تيك توك:', e?.message || e); }
            for (const v of found) {
                if (clips.length >= PACK_SIZE) break;
                if (videos.has(v.id)) continue;
                videos.set(v.id, v);
                try {
                    const buf = await getEditBuf(v, notes);
                    if (buf) await cutClips(buf, v.duration || CLIP_SEC);
                } catch (e) { console.error('[بحث_صوتي]', v.id, e?.message || e); }
            }
            if (notes.length) console.error('[بحث_صوتي] تيك توك:', notes.join(' | '));
        }
        let sent = 0;
        for (const clip of clips) {
            try { await sendSoundSticker(c, clip); sent++; } catch (e) { console.error('[بحث_صوتي] الإرسال:', e?.message || e); }
            await new Promise((r) => setTimeout(r, 250));
        }
        await c.reply(sent ? `✅ اكتملت الحزمة الصوتية: ${sent} ملصقاً.` : '❌ تعذر تجهيز ملصقات صوتية الآن، حاول لاحقاً أو جرّب اسماً آخر.');
    } finally { busy.delete(c.from); }
}

// .بحث_صوتي <اسم> : ملصق واحد له صوت للشخصية يُرسل مباشرة
const SEARCH_LIMIT_MS = 100000;   // بعدها يصل رد بالفشل بدل الصمت
const within = (promise, ms) => new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('TIMEOUT')), ms);
    Promise.resolve(promise).then(resolve, reject).finally(() => clearTimeout(timer));
});

export async function cmdSoundSearch(c, { makeSticker, translate }) {
    const name = c.args.replace(/\s+/g, ' ').trim().slice(0, 60);
    if (!name) return c.reply('📌 اكتب اسم الشخصية بعد الأمر.\nمثال: `.بحث_صوتي ايرين`');
    const end = Date.now() + SEARCH_LIMIT_MS;
    const step = (promise, max) => within(promise, Math.max(1, Math.min(max, end - Date.now())));
    const log = (where, e) => console.error('[بحث_صوتي]', where, e?.message || e);
    let keyword = name;
    if (/[\u0600-\u06FF]/.test(name)) {
        try { keyword = (await step(translate(name, 'en'), 8000)).text.trim() || name; } catch (e) { log('الترجمة', e); }
    }
    const send = async (buffer) => {
        const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd_one_'));
        try {
            const input = path.join(dir, 'in.mp4');
            fs.writeFileSync(input, buffer);
            const clip = await buildClip(input, 0, makeSticker);
            if (!clip) throw new Error('NO_AUDIO');   // مقطع بلا صوت: نجرّب غيره
            await sendSoundSticker(c, clip, c.msg);
        } finally { fs.rmSync(dir, { recursive: true, force: true }); }
    };
    const notes = [];
    // تيك توك أولاً لأنه أسرع، ثم يوتيوب
    try {
        const found = await step(tiktokSearch(`${keyword} voice`, notes), 25000);
        for (const v of found.slice(0, 4)) {
            if (Date.now() >= end) break;
            try {
                const buf = await step(getEditBuf(v, notes), 30000);
                if (buf) return await step(send(buf), 60000);
            } catch (e) { log('تيك توك ' + v.id, e); }
        }
    } catch (e) { log('بحث تيك توك', e); }
    try {
        const found = (await step(searchVideos(`${keyword} anime voice lines shorts`, 10), 20000)).filter((v) => v.duration >= CLIP_SEC && v.duration <= 180);
        for (const v of found.slice(0, 2)) {
            if (Date.now() >= end) break;
            try { return await step(send((await step(withSlot(() => downloadYt(v.id, '360')), 45000)).buffer), 45000); }
            catch (e) { log('يوتيوب ' + v.id, e); }
        }
    } catch (e) { log('بحث يوتيوب', e); }
    if (notes.length) log('تفاصيل', notes.join(' | '));
    await c.reply('❌ تعذر جلب ملصق صوتي الآن، حاول لاحقاً أو جرّب اسماً آخر.');
}
