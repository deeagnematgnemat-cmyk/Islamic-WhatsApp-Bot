// ============ effects.js : مؤثرات الصوت (.مؤثرات) ============
import { heavy } from './lib/limit.js';
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { fileURLToPath } from 'url';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import pino from 'pino';
import { sendEffectsForm } from './menu.js';

const MAX_SEC = 7 * 60;
const IMAGE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'effects_eren.jpg');
const BUNDLED = await import('ffmpeg-static').then((m) => m.default).catch(() => null);
const FFMPEGS = [...new Set([process.env.FFMPEG_PATH, fs.existsSync('/usr/bin/ffmpeg') ? '/usr/bin/ffmpeg' : null, 'ffmpeg', BUNDLED].filter(Boolean))];

// تغيير الحدة مع السرعة، وتغيير الحدة فقط
const rate = (r) => `aresample=44100,asetrate=${Math.round(44100 * r)},aresample=44100`;
const pitch = (r) => `${rate(r)},atempo=${(1 / r).toFixed(4)}`;

// [الأمر، الرمز، الوصف، فلتر ffmpeg]
const GROUPS = [
    ['قوة الصوت', [
        ['bass', '🔊', 'دقّات أقوى', 'bass=g=10,alimiter=limit=0.95'],
        ['fat', '🥁', 'قاع ثقيل جداً', 'bass=g=18:f=90,alimiter=limit=0.9'],
        ['earrape', '📢', 'علو صاخب', 'volume=8,alimiter=limit=0.7'],
        ['blown', '💥', 'سماعة مخروشة', 'volume=4,acrusher=bits=10:mix=0.6,alimiter=limit=0.8'],
        ['smooth', '🕊️', 'نعومة وهدوء', 'lowpass=f=4500,highpass=f=80']
    ]],
    ['تغيير الطبقة', [
        ['deep', '🌑', 'نبرة غليظة', pitch(0.8)],
        ['demon', '👹', 'وحش الظلام', `${pitch(0.65)},aecho=0.8:0.7:40:0.3`],
        ['helium', '🎈', 'نبرة هيليوم', pitch(1.5)],
        ['tupai', '🐿️', 'سنجاب صغير', rate(1.45)],
        ['robot', '🤖', 'آلي معدني', "afftfilt=real='hypot(re,im)*sin(0)':imag='hypot(re,im)*cos(0)':win_size=512:overlap=0.75"]
    ]],
    ['الإيقاع', [
        ['fast', '⚡', 'أسرع مرة ونصف', 'atempo=1.5'],
        ['superfast', '🚀', 'أسرع مرتين', 'atempo=2.0'],
        ['slow', '🐢', 'تمهّل خفيف', 'atempo=0.75'],
        ['superslow', '🦥', 'تمهّل شديد', 'atempo=0.5'],
        ['nightcore', '🌙', 'إيقاع ليلي حماسي', rate(1.25)],
        ['reverse', '⏪', 'من الآخر للأول', 'areverse']
    ]],
    ['أجواء وأماكن', [
        ['echo', '🔁', 'ترديد', 'aecho=0.8:0.8:500:0.4'],
        ['cave', '🕳️', 'داخل مغارة', 'aecho=0.8:0.85:250|420|600:0.5|0.35|0.2'],
        ['concert', '🏟️', 'مسرح واسع', 'aecho=0.8:0.9:60|110|180:0.45|0.35|0.25'],
        ['underwater', '🌊', 'أعماق البحر', 'lowpass=f=450,aecho=0.8:0.8:40:0.4,volume=1.8'],
        ['phone', '☎️', 'مكالمة هاتفية', 'highpass=f=350,lowpass=f=3200,volume=1.5'],
        ['radio', '📻', 'مذياع عتيق', 'highpass=f=500,lowpass=f=2800,acrusher=bits=9:mix=0.4,volume=1.5']
    ]],
    ['لمسات خاصة', [
        ['tremolo', '〰️', 'نبض متقطع', 'tremolo=f=7:d=0.8'],
        ['vibrato', '🎸', 'رعشة نغمية', 'vibrato=f=7:d=0.5'],
        ['8bit', '👾', 'ألعاب زمان', 'acrusher=bits=8:samples=6:mix=1']
    ]]
];
const EFFECTS = new Map(GROUPS.flatMap(([, list]) => list.map(([name, icon, label, filter]) => [name, { icon, label, filter }])));
export const effectCommandNames = [...EFFECTS.keys()];

const run = (bin, args) => heavy(() => new Promise((resolve, reject) => {
    execFile(bin, ['-y', '-v', 'error', ...args], { timeout: 180000, maxBuffer: 16 * 1024 * 1024 }, (err, out, stderr) => {
        if (err) { err.message = `${bin}: ${String(stderr || err.message).slice(-300)}`; return reject(err); }
        resolve();
    });
}));

export async function applyEffect(input, name) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fx_'));
    const src = path.join(dir, 'in');
    const out = path.join(dir, 'out.m4a');
    try {
        fs.writeFileSync(src, input);
        let last;
        for (const bin of FFMPEGS) {
            try {
                await run(bin, ['-t', String(MAX_SEC), '-i', src, '-vn', '-map', '0:a:0', '-af', EFFECTS.get(name).filter, '-c:a', 'aac', '-b:a', '128k', '-ar', '44100', '-f', 'mp4', out]);
                return fs.readFileSync(out);
            } catch (e) { last = e; }
        }
        throw last;
    } finally {
        fs.rmSync(dir, { recursive: true, force: true });
    }
}

// فكّ أغلفة الرسائل المؤقتة وعرض لمرة واحدة
function unwrap(m) {
    for (let i = 0; i < 4 && m; i++) {
        const inner = m.ephemeralMessage?.message || m.viewOnceMessage?.message || m.viewOnceMessageV2?.message || m.viewOnceMessageV2Extension?.message || m.documentWithCaptionMessage?.message;
        if (!inner) break;
        m = inner;
    }
    return m;
}

const mediaOf = (m) => m?.audioMessage || m?.videoMessage || (/^(audio|video)\//.test(m?.documentMessage?.mimetype || '') ? m.documentMessage : null);

async function showMenu(sock, from, sender) {
    const text = `⟬ 🎧 *مـخْـتَـبَـرُ الـصَّـوْت* 🎧 ⟭
╔═══ ✧ ═══ ⚔️ ═══ ✧ ═══╗

┊ 👤 ضـيـفـنـا ◂ @${sender.split('@')[0]}
┊ 🎚️ الـمـؤثـرات ◂ ${EFFECTS.size}
┊ ⏱️ أقـصـى مـدة ◂ 7 دقـائـق

┄┄┄┄┄┄ *الـطـريـقـة* ┄┄┄┄┄┄
① افتح القائمة وانسخ الأمر
② رُدّ به على مقطع صوتي أو فيديو

╚═══ ✧ ═══ 🍷 ═══ ✧ ═══╝`;
    const groups = GROUPS.map(([title, list]) => ({
        title,
        items: list.map(([name, icon, label]) => ({ text: `${icon} ${label} ⟢ .${name}`, code: `.${name}` }))
    }));
    try {
        await sendEffectsForm(sock, from, { text, footer: '『✦』 𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉 『✦』', image: fs.readFileSync(IMAGE), mentionJid: sender, groups });
    } catch (e) {
        console.error('تعذر إرسال استمارة المؤثرات:', e?.message || e);
        const list = groups.map((g) => `\n*◈ ${g.title}*\n${g.items.map((i) => i.text).join('\n')}`).join('\n');
        await sock.sendMessage(from, { text: `${text}\n${list}`, mentions: [sender] });
    }
}

export async function handleEffectsCommand({ sock, msg, from, sender, cmdBase }) {
    if (cmdBase === 'مؤثرات') { await showMenu(sock, from, sender); return true; }
    if (!EFFECTS.has(cmdBase)) return false;
    const reply = (text) => sock.sendMessage(from, { text }, { quoted: msg });

    const own = unwrap(msg.message);
    const quoted = unwrap(own?.extendedTextMessage?.contextInfo?.quotedMessage);
    const container = mediaOf(quoted) ? quoted : (mediaOf(own) ? own : null);
    if (!container) { await reply(`📌 رُدّ على مقطع صوتي أو فيديو بالأمر \`.${cmdBase}\``); return true; }
    if (Number(mediaOf(container).seconds || 0) > MAX_SEC) { await reply('⏱️ المقطع أطول من 7 دقائق.'); return true; }

    try {
        const input = await downloadMediaMessage({ key: msg.key, message: container }, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });
        const audio = await applyEffect(input, cmdBase);
        await sock.sendMessage(from, { audio, mimetype: 'audio/mp4' }, { quoted: msg });
    } catch (e) {
        console.error('[مؤثرات]', e?.message || e);
        await reply('❌ تعذر تطبيق المؤثر على هذا المقطع.');
    }
    return true;
}
