// الملصقات الصوتية: .ملصق_صوتي
// مكتبة Baileys الحالية لا تعرف هذا النوع بعد، لذلك نضيف حقوله يدوياً عند ترميز الرسالة.
// البنية: Message(134) → FutureProofMessage.message(1) → stickerMessage(26) → audioMessage(26) مع streamingSidecar
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { execFile } from 'child_process';
import * as BaileysNs from '@whiskeysockets/baileys';

// نجرب أكثر من نسخة ffmpeg حتى لا يتوقف الأمر بسبب نسخة ناقصة أو مسار خاطئ
// ffmpeg-static نسخة مرفقة مع المشروع تُستعمل إذا لم يوجد ffmpeg صالح على السيرفر
const BUNDLED_FFMPEG = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
const FFMPEGS = [...new Set([process.env.FFMPEG_PATH, fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null, 'ffmpeg', BUNDLED_FFMPEG].filter(Boolean))];
const CLIP_SEC = 5;          // مدة الملصق الصوتي المصنوع من فيديو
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
    } catch (e) { console.error('[ملصق_صوتي] المصغرة:', e?.message || e); }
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
