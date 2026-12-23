// الملصقات الصوتية: .ملصق_صوتي و .بحث_صوتي
// مكتبة Baileys الحالية لا تعرف هذا النوع بعد، لذلك نضيف حقوله يدوياً عند ترميز الرسالة.
// البنية: Message(134) → message(1) → stickerMessage(26) → audioMessage(26)
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import * as BaileysNs from '@whiskeysockets/baileys';
import { searchVideos, downloadYt, withSlot } from './lib/dl.js';

const FFMPEG = process.env.FFMPEG_PATH || (fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : 'ffmpeg');
const CLIP_SEC = 5;          // مدة الملصق الصوتي المصنوع من فيديو
const PACK_SIZE = 30;
const lib = (name) => BaileysNs[name] || BaileysNs.default?.[name];
const SOUNDS = new WeakMap(); // stickerMessage -> audioMessage

export function patchProto(proto = lib('proto')) {
    const Message = proto?.Message;
    if (!Message || Message.encode.soundPatched) return;
    const original = Message.encode;
    const encode = function (message, writer) {
        const sticker = message?.stickerMessage;
        const audio = sticker && SOUNDS.get(sticker);
        if (!audio) return original.call(this, message, writer);
        const w = original.call(this, { ...message, stickerMessage: null }, writer);
        w.uint32((134 << 3) | 2).fork();
        w.uint32((1 << 3) | 2).fork();
        w.uint32((26 << 3) | 2).fork();
        proto.Message.StickerMessage.encode(sticker, w);
        w.uint32((26 << 3) | 2).bytes(proto.Message.AudioMessage.encode(audio).finish());
        w.ldelim().ldelim().ldelim();
        return w;
    };
    encode.soundPatched = true;
    Message.encode = encode;
}

const ffmpeg = (args) => new Promise((resolve, reject) => {
    execFile(FFMPEG, ['-y', '-v', 'error', ...args], { timeout: 120000, maxBuffer: 16 * 1024 * 1024 }, (err) => (err ? reject(err) : resolve()));
});

// يقص مقطعاً من الفيديو ويرجع (ملصقاً متحركاً + صوته) أو null إذا لم يكن فيه صوت
async function buildClip(input, start, makeSticker) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'snd_'));
    const video = path.join(dir, 'v.mp4'), sound = path.join(dir, 'a.ogg');
    try {
        const cut = ['-ss', String(start), '-t', String(CLIP_SEC), '-i', input];
        try {
            await ffmpeg([...cut, '-vn', '-c:a', 'libopus', '-b:a', '48k', '-ar', '48000', '-ac', '1', '-f', 'ogg', sound]);
        } catch (e) { return null; }
        await ffmpeg([...cut, '-an', '-vf', 'fps=10,scale=512:512:force_original_aspect_ratio=decrease:force_divisible_by=2', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', video]);
        const clip = fs.readFileSync(video);
        let sticker = await makeSticker(clip, 40);
        if (sticker.length > 1000000) sticker = await makeSticker(clip, 10);
        return { sticker, audio: fs.readFileSync(sound) };
    } finally { fs.rmSync(dir, { recursive: true, force: true }); }
}

async function sendSoundSticker(c, { sticker, audio }, quoted) {
    patchProto();
    const upload = c.sock.waUploadToServer;
    const { stickerMessage } = await lib('prepareWAMessageMedia')({ sticker, isAnimated: true, width: 512, height: 512 }, { upload });
    const { audioMessage } = await lib('prepareWAMessageMedia')({ audio, mimetype: 'audio/ogg; codecs=opus', ptt: false, seconds: CLIP_SEC }, { upload });
    const full = lib('generateWAMessageFromContent')(c.from, { stickerMessage }, { userJid: c.sock.user.id, ...(quoted ? { quoted } : {}) });
    SOUNDS.set(full.message.stickerMessage, audioMessage);
    await c.sock.relayMessage(c.from, full.message, { messageId: full.key.id });
}

export async function cmdSoundSticker(c, { getTarget, download, makeSticker }) {
    const t = getTarget(c, ['videoMessage', 'documentMessage']);
    if (!t || (t.kind === 'documentMessage' && !/^video\//.test(t.node.mimetype || ''))) return c.reply('📌 أرسل فيديو مع الأمر، أو رد على فيديو بالأمر `.ملصق_صوتي`');
    const input = path.join(os.tmpdir(), `snd_in_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`);
    try {
        fs.writeFileSync(input, await download(c, t));
        const clip = await buildClip(input, 0, makeSticker);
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
        await c.reply(`╭━━━〔 🔊 〕━━━╮\n『 ${name} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n〔 🔎 〕 جاري تجهيز الحزمة الصوتية، تصلك الملصقات تباعاً...`);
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
        let sent = 0;
        for (const v of videos.values()) {
            if (sent >= PACK_SIZE) break;
            const input = path.join(os.tmpdir(), `snd_yt_${Date.now()}_${v.id}.mp4`);
            try {
                const file = await withSlot(() => downloadYt(v.id, '360'));
                fs.writeFileSync(input, file.buffer);
                // حتى 3 مقاطع غير متداخلة من الفيديو الواحد
                const count = Math.min(3, Math.floor(v.duration / CLIP_SEC));
                for (let i = 0; i < count && sent < PACK_SIZE; i++) {
                    const clip = await buildClip(input, Math.floor((v.duration / count) * i), makeSticker);
                    if (!clip) break;
                    await sendSoundSticker(c, clip);
                    sent++;
                    await new Promise((r) => setTimeout(r, 1500));
                }
            } catch (e) { console.error('[بحث_صوتي]', v.id, e?.message || e); }
            finally { fs.rmSync(input, { force: true }); }
        }
        await c.reply(sent ? `✅ اكتملت الحزمة الصوتية: ${sent} ملصقاً.` : '❌ تعذر تجهيز ملصقات صوتية الآن، حاول لاحقاً أو جرّب اسماً آخر.');
    } finally { busy.delete(c.from); }
}
