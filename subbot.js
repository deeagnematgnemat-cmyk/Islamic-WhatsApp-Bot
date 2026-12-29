// ============ نظام التنصيب (بوتات فرعية) - الحد الأقصى 10 ============
import fs from 'fs';
import { gifMedia } from './gifform.js';
import { styledFor } from './forms.js';
import path from 'path';
import { sendSectionWithButtons, sendImageWithButtons } from './menu.js';
import { downloadMediaMessage } from '@whiskeysockets/baileys';
import pino from 'pino';

// رابط موقع التنصيب: يُقرأ تلقائياً في Railway وRender، أو اكتبه هنا بين العلامتين
export const SITE_URL = ''
    || process.env.SITE_URL
    || process.env.RENDER_EXTERNAL_URL
    || (process.env.RAILWAY_PUBLIC_DOMAIN ? `https://${process.env.RAILWAY_PUBLIC_DOMAIN}` : '');

const MAX_FILE = './subbots_max.json';
let MAX_SUBBOTS = 10;
try { const v = parseInt(JSON.parse(fs.readFileSync(MAX_FILE, 'utf8'))?.max, 10); if (v >= 0) MAX_SUBBOTS = v; } catch (e) {}
function setMaxSubbots(n) { MAX_SUBBOTS = n; try { fs.writeFileSync(MAX_FILE, JSON.stringify({ max: n })); } catch (e) {} }
const SESSIONS_DIR = './subbots_sessions';
const LIST_FILE = './subbots.json';
const PAIR_TIMEOUT_MS = 3 * 60 * 1000; // مهلة إدخال الكود: 3 دقائق

let startBotFn = null;
// .ايقاف_التنصيب : يمنع أي تنصيب جديد (واتساب وموقع) حتى .تفعيل_التنصيب
const INSTALL_STOP_FILE = './install_stopped.json';
const INSTALL_STOP_MSG = 'التنصيب متوقف حالياً.';
let installStopped = fs.existsSync(INSTALL_STOP_FILE);
// .منع_تنصيب : يمنع التنصيب في مجموعة محددة فقط حتى .سماح_تنصيب
const BLOCKED_INSTALL_FILE = './install_blocked_groups.json';
let blockedInstallGroups = new Set();
try { blockedInstallGroups = new Set(JSON.parse(fs.readFileSync(BLOCKED_INSTALL_FILE, 'utf8'))); } catch (e) {}
export function isInstallBlocked(gid) { return blockedInstallGroups.has(gid); }
export function setInstallBlocked(gid, v) {
    v ? blockedInstallGroups.add(gid) : blockedInstallGroups.delete(gid);
    try { fs.writeFileSync(BLOCKED_INSTALL_FILE, JSON.stringify([...blockedInstallGroups])); } catch (e) {}
}
export function isInstallStopped() { return installStopped; }
export function setInstallStopped(v) {
    installStopped = v;
    try { v ? fs.writeFileSync(INSTALL_STOP_FILE, '{}') : fs.rmSync(INSTALL_STOP_FILE, { force: true }); } catch (e) {}
}
let isStoppedFn = () => false;
const subs = new Map(); // الرقم -> بيانات البوت الفرعي

// ----- إعدادات كل بوت منصّب (الوضع + المشرفون) تُحفظ في ملف مستقل
const SETTINGS_FILE = './subbots_settings.json';
let settingsStore = {};
try { settingsStore = JSON.parse(fs.readFileSync(SETTINGS_FILE, 'utf8')) || {}; } catch (e) { settingsStore = {}; }

function saveSettings() {
    try { fs.writeFileSync(SETTINGS_FILE, JSON.stringify(settingsStore)); } catch (e) {}
}

function getSettings(number) {
    if (!settingsStore[number]) settingsStore[number] = { mode: 'public', mods: [] };
    const st = settingsStore[number];
    if (st.mode !== 'private') st.mode = 'public';
    if (!Array.isArray(st.mods)) st.mods = [];
    return st;
}

async function ppOf(sock, jid) {
    try { return await sock.profilePictureUrl(jid, 'image'); } catch (e) { return 'https://i.ibb.co/3Y7vn8zZ/1001256689-1.png'; }
}

const ownerOf = (sock) => (sock?.user?.id || '').split(':')[0].split('@')[0].replace(/[^0-9]/g, '');

// يستخرج الرقم الحقيقي من معرّف (يدعم @lid)
async function numberOfJid(sock, msg, jid, useMsgKeys = false) {
    const pnOf = (j) => (typeof j === 'string' && j.endsWith('@s.whatsapp.net')) ? j.split('@')[0].split(':')[0].replace(/[^0-9]/g, '') : '';
    let num = pnOf(jid);
    if (num) return num;
    if (useMsgKeys) {
        const k = msg?.key || {};
        for (const j of [k.participantPn, k.participantAlt, k.senderPn, k.remoteJidAlt, msg?.participant_pn]) {
            num = pnOf(j);
            if (num) return num;
        }
    }
    try {
        const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(jid);
        return pnOf(pn) || String(pn || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
    } catch (e) { return ''; }
}

const digitsOf = (j) => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');

// معرّف الشخص المطلوب للنخبة: رقمه، وإن تعذر فمن أعضاء المجموعة، وإلا معرّفه المخفي (LID)
async function eliteTarget(sock, msg, from, jid) {
    let num = await numberOfJid(sock, msg, jid);
    const lid = String(jid).endsWith('@lid') ? digitsOf(jid) : '';
    if ((!num || num === lid) && lid) {
        try {
            const p = (await sock.groupMetadata(from)).participants.find((x) => digitsOf(x.id) === lid || digitsOf(x.lid) === lid);
            num = digitsOf([p?.phoneNumber, p?.jid, p?.id].find((j) => String(j || '').endsWith('@s.whatsapp.net'))) || lid;
        } catch (e) { num = lid; }
    }
    return { num, lid };
}

function fmtDuration(ms) {
    const m = Math.floor(ms / 60000), h = Math.floor(m / 60), d = Math.floor(h / 24);
    if (d) return `${d} يوم و${h % 24} ساعة`;
    if (h) return `${h} ساعة و${m % 60} دقيقة`;
    return `${m} دقيقة`;
}

// يُستدعى من index.js: هل يتجاهل هذا البوت المنصّب المرسل لأن الوضع «خاص»؟
export async function isSubBotPrivateBlocked({ sock, msg, sender, isFromMe }) {
    try {
        if (!sock?.isSubBot) return false;
        const owner = ownerOf(sock);
        const st = getSettings(owner);
        if (st.mode !== 'private') return false;
        if (isFromMe) return false;
        const num = await numberOfJid(sock, msg, sender, true);
        if (num && (num === owner || st.mods.includes(num))) return false;
        const id = digitsOf(sender);   // قد لا يُعرف رقم العضو فيصل بمعرّفه المخفي
        if (st.mods.includes(id) || Object.entries(st.lids || {}).some(([n, lid]) => lid === id && st.mods.includes(n))) return false;
        return true;
    } catch (e) { return false; }
}

// ----- اسم البوت وصورته/فيديوه لكل بوت منصّب (تظهر في الاستمارات)
const MEDIA_DIR = './subbots_media';
const BRAND_PATTERNS = [/𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉/gu, /𝐸𝓇𝑒𝓃 𝐵𝑜[𝓉𝑡]/gu, /Eren Bot/g];

function brandStr(s, name) {
    for (const p of BRAND_PATTERNS) s = s.replace(p, () => name);
    return s;
}

function brandWalk(v, name, depth = 0) {
    if (typeof v === 'string') return brandStr(v, name);
    if (!v || typeof v !== 'object' || depth > 8) return v;
    if (ArrayBuffer.isView(v) || v instanceof ArrayBuffer || typeof v.pipe === 'function') return v;
    if (Array.isArray(v)) return v.map(x => brandWalk(x, name, depth + 1));
    if (Object.getPrototypeOf(v) === Object.prototype) {
        const out = {};
        for (const k of Object.keys(v)) out[k] = brandWalk(v[k], name, depth + 1);
        return out;
    }
    for (const k of Object.keys(v)) { try { v[k] = brandWalk(v[k], name, depth + 1); } catch (e) {} }
    return v;
}

// يستبدل اسم البوت الافتراضي بالاسم الذي حدده صاحب البوت المنصّب في كل رسائله (الاستمارات وغيرها)
function applyBrand(sock) {
    const nameOf = () => { try { return settingsStore[ownerOf(sock)]?.name || ''; } catch (e) { return ''; } };
    const origSend = sock.sendMessage.bind(sock);
    sock.sendMessage = (jid, content, options) => {
        try {
            const n = nameOf();
            if (n && content && typeof content === 'object' && !('react' in content) && !('delete' in content) && !('forward' in content)) content = brandWalk(content, n);
        } catch (e) {}
        return origSend(jid, content, options);
    };
    const origRelay = sock.relayMessage.bind(sock);
    sock.relayMessage = (jid, message, opts) => {
        try { const n = nameOf(); if (n) message = brandWalk(message, n); } catch (e) {}
        return origRelay(jid, message, opts);
    };
}

// .تفاعل_فرعي : تفاعل تلقائي على رسائل صاحب البوت المنصّب (رسائل البوت نفسه تصل بنوع append فلا يتفاعل عليها)
function autoReact(sock) {
    sock.ev.on('messages.upsert', ({ messages, type }) => {
        if (type !== 'notify') return;
        const emoji = settingsStore[ownerOf(sock)]?.react;
        if (!emoji) return;
        for (const m of messages) {
            if (isStoppedFn(m.key?.remoteJid) || !m.key?.fromMe || !m.message || m.message.reactionMessage || m.message.protocolMessage) continue;
            sock.sendMessage(m.key.remoteJid, { react: { text: emoji, key: m.key } }).catch(() => {});
        }
    });
}

// تُستدعى من index.js: صورة/فيديو استمارة .بوت الخاص بالبوت المنصّب (null إذا لم يحدد صاحبه شيئاً أو كان البوت الرئيسي)
export function getSubBotMedia(sock) {
    try {
        if (!sock?.isSubBot) return null;
        const st = settingsStore[ownerOf(sock)];
        if (!st?.media || !st.mediaFile || !fs.existsSync(st.mediaFile)) return null;
        return { file: st.mediaFile, type: st.media };
    } catch (e) { return null; }
}

function saveList() {
    try { fs.writeFileSync(LIST_FILE, JSON.stringify([...subs.values()].filter(e => e.connected).map(e => e.number))); } catch (e) {}
}

function readList() {
    try { return JSON.parse(fs.readFileSync(LIST_FILE, 'utf8')); } catch (e) { return []; }
}

// تشغيل بوت فرعي. opts: { onCode, onConnected, onFail, onTimeout }
function launch(number, opts = {}) {
    const dir = path.join(SESSIONS_DIR, number);
    const isNew = !fs.existsSync(path.join(dir, 'creds.json'));
    fs.mkdirSync(dir, { recursive: true });

    const entry = {
        number, dir, stopped: false, connected: false, sock: null, codeRequested: false, timer: null,

        // يستدعيها startBot كل مرة ينشئ فيها اتصالاً
        onSock(sock) {
            entry.sock = sock;
            applyBrand(sock); autoReact(sock);
            sock.ev.on('connection.update', ({ connection }) => {
                if (connection === 'open' && !entry.connected) {
                    entry.connected = true;
                    entry.connectedAt = Date.now();
                    clearTimeout(entry.timer);
                    saveList();
                    if (opts.onConnected) opts.onConnected();
                }
            });
            if (isNew && !entry.codeRequested) {
                entry.codeRequested = true;
                requestCode(entry, sock, opts);
            }
        },

        // إذا فصل المستخدم الجهاز من هاتفه
        onLoggedOut() { removeSub(number); }
    };

    subs.set(number, entry);

    if (isNew) {
        entry.timer = setTimeout(async () => {
            if (!entry.connected) {
                await removeSub(number);
                if (opts.onTimeout) opts.onTimeout();
            }
        }, PAIR_TIMEOUT_MS);
    }

    startBotFn(dir, entry);
    return entry;
}

async function requestCode(entry, sock, opts) {
    for (let i = 0; i < 3; i++) {
        await new Promise(r => setTimeout(r, 3000));
        if (entry.stopped) return;
        try {
            let code = await sock.requestPairingCode(entry.number);
            code = code?.match(/.{1,4}/g)?.join('-') || code;
            if (opts.onCode) opts.onCode(code);
            return;
        } catch (e) {
            if (i === 2) {
                await removeSub(entry.number);
                if (opts.onFail) opts.onFail(e);
            }
        }
    }
}

async function removeSub(number) {
    const entry = subs.get(number);
    if (!entry) return false;
    entry.stopped = true;
    clearTimeout(entry.timer);
    subs.delete(number);
    try { if (entry.connected && entry.sock) await entry.sock.logout(); } catch (e) {}
    try { entry.sock?.end?.(undefined); } catch (e) {}
    try { entry.sock?.ws?.close(); } catch (e) {}
    try { fs.rmSync(entry.dir, { recursive: true, force: true }); } catch (e) {}
    try { for (const ext of ['jpg', 'mp4']) fs.rmSync(path.join(MEDIA_DIR, `${number}.${ext}`), { force: true }); } catch (e) {}
    if (settingsStore[number]) { delete settingsStore[number]; saveSettings(); }
    saveList();
    return true;
}

// يُستدعى من index.js: اتصالات البوتات المنصّبة المتصلة حالياً
export function getSubBotSocks() {
    return [...subs.values()].filter(e => e.connected && e.sock && !e.stopped).map(e => e.sock);
}

// تُستدعى مرة واحدة من index.js بعد تشغيل البوت الرئيسي: تعيد تشغيل البوتات المحفوظة
export function initSubBots(startBot, isStopped) {
    startBotFn = startBot;
    if (isStopped) isStoppedFn = isStopped;
    readList().forEach((number, i) => {
        if (!fs.existsSync(path.join(SESSIONS_DIR, number, 'creds.json'))) return;
        setTimeout(() => { if (!subs.has(number)) launch(number); }, 10000 + i * 5000);
    });
}

const SECTION_TEXT =
`📲 𝑰𝑵𝑺𝑻𝑨𝑳𝑳  ┊  ⋆｡˚ ❀ قِـسْـمُ الـتَّـنْـصِـيـب ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ أوامر التنصيب
◦ 📥 .تنصيب
◦ 🗑️ .الغاء_تنصيب
◦ 📋 .قائمة_التنصيب

طريقة التنصيب:
1️⃣ أرسل .تنصيب للبوت في الخاص
2️⃣ سيصلك كود من 8 خانات
3️⃣ واتساب ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف
4️⃣ أدخل الكود خلال 3 دقائق وانتظر رسالة النجاح

⚠️ الحد الأقصى للبوتات المنصّبة: __MAX__

┈┈┈┈┈┈┈┈┈
𝑰𝑵𝑺𝑻𝑨𝑳𝑳`;

const SECTION16_TEXT =
`🔧 𝑺𝑼𝑩 𝑩𝑶𝑻  ┊  ⋆｡˚ ❀ قِـسْـمُ الـفَـرْعِـيّ ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ التشغيل
◦ 📊 .حالة_بوتي
◦ 🔄 .اعادة_تشغيل
◦ 🗑️ .حذف_بوتي

❖ 𝟎𝟐 ┊ الوضع والنخبة
◦ 🔒 .وضع_خاص
◦ 🌐 .وضع_عام
◦ 👥 .نخبة_بوتي @منشن
◦ ➖ .نخبة_بوتي حذف @منشن
◦ 📋 .نخبة_بوتي

❖ 𝟎𝟑 ┊ تخصيص البوت
◦ ✏️ .اسم_البوت <الاسم>
◦ 🖼️ .صورة_البوت
◦ 💫 .تفاعل_فرعي <إيموجي> تفعيل / ايقاف

ملاحظات:
• أوامر هذا القسم تعمل من داخل بوتك المنصّب فقط.
• قسم الفرعي وكل أوامره لصاحب البوت والمطور فقط.
• في الوضع الخاص يتجاهل البوت أي شخص غير صاحبه ونخبته.
• دور النخبة الوحيد: أن يستجيب له البوت في الوضع الخاص.

┈┈┈┈┈┈┈┈┈
𝑺𝑼𝑩 𝑩𝑶𝑻`;

const SUB_ONLY = ['حالة_بوتي', 'حذف_بوتي', 'نخبة_بوتي', 'اسم_البوت', 'صورة_البوت', 'تفاعل_فرعي'];
const SUB_OVERRIDE = ['وضع_خاص', 'وضع_عام', 'اعادة_تشغيل'];   // موجودة أصلاً للبوت الرئيسي: نعترضها داخل البوت المنصّب فقط

const SUB_FORMS = {
    'حالة_بوتي': ['📊', 'حالة بوتك'],
    'اسم_البوت': ['🏷️', 'اسم البوت'],
    'صورة_البوت': ['🖼️', 'صورة البوت'],
    'حذف_بوتي': ['🗑️', 'حذف البوت'],
    'عدد_المنصبين': ['🔢', 'عدد المنصبين'],
};

// أوامر قسم «الفرعي». ترجع true إذا عالجت الأمر
async function handleSub16({ sock, msg, from, sender, cmd, cmdBase, isDev }) {
    const reply = (text, mentions) => sock.sendMessage(from, { text: styledFor(SUB_FORMS, cmdBase, text), ...(mentions ? { mentions } : {}) }, { quoted: msg });

    // داخل البوت المنصّب: قسم الفرعي وأوامره لصاحب البوت والمطور فقط (المشرفون وظيفتهم الاستجابة في الوضع الخاص فقط)
    let senderNum = '', isOwner = true;
    if (sock.isSubBot) {
        const ownerNum = ownerOf(sock);
        senderNum = msg.key?.fromMe ? ownerNum : await numberOfJid(sock, msg, sender, true);
        isOwner = isDev || (!!senderNum && senderNum === ownerNum);
    }

    if (cmdBase === '16' || cmdBase === 'الفرعي') {
        if (sock.isSubBot && !isOwner) { await reply('❌ هذا القسم لصاحب البوت والمطور فقط.'); return true; }
        { const pp = await ppOf(sock, sender); if (!(await sendSectionWithButtons(sock, from, SECTION16_TEXT, pp, sender))) await sock.sendMessage(from, { ...(await gifMedia({ url: pp })), caption: SECTION16_TEXT, mentions: [sender] }, { quoted: msg }).catch(() => reply(SECTION16_TEXT)); }
        return true;
    }

    const isNew = SUB_ONLY.includes(cmdBase);
    const isOverride = SUB_OVERRIDE.includes(cmdBase) && sock.isSubBot;
    if (!isNew && !isOverride) return false;

    if (!sock.isSubBot) {
        await reply('⚠️ أوامر هذا القسم تعمل من داخل بوتك المنصّب فقط.\nأرسل `.تنصيب` لتنصيب بوتك.');
        return true;
    }

    const owner = ownerOf(sock);
    const st = getSettings(owner);
    const entry = subs.get(owner);

    if (cmdBase === 'حالة_بوتي') {
        if (!isOwner) { await reply('❌ هذا الأمر لصاحب البوت والمطور فقط.'); return true; }
        const up = entry?.connectedAt ? fmtDuration(Date.now() - entry.connectedAt) : 'غير معروف';
        await reply(`📊 *حالة بوتك:*\n\n> 📱 الرقم: ${owner}\n> 🟢 الحالة: يعمل\n> ⏱️ مدة التشغيل: ${up}\n> ${st.mode === 'private' ? '🔒 الوضع: خاص' : '🌐 الوضع: عام'}\n> 👥 عدد النخبة: ${st.mods.length}`);
        return true;
    }

    if (!isOwner) { await reply('❌ هذا الأمر لصاحب البوت والمطور فقط.'); return true; }

    if (cmdBase === 'تفاعل_فرعي') {
        const raw = msg.message?.conversation || msg.message?.extendedTextMessage?.text || '';
        const words = raw.trim().split(/\s+/).slice(1);
        if (words.some((w) => /^(ايقاف|إيقاف|توقيف)$/.test(w))) {
            delete st.react; saveSettings();
            await reply('✅ تم إيقاف التفاعل التلقائي.');
            return true;
        }
        const emoji = words.find((w) => /\p{Extended_Pictographic}/u.test(w));
        if (!emoji || !words.includes('تفعيل')) { await reply('📌 الاستخدام: `.تفاعل_فرعي ❤️ تفعيل` أو `.تفاعل_فرعي ايقاف`'); return true; }
        st.react = emoji; saveSettings();
        await reply(`✅ تم تفعيل التفاعل التلقائي على رسائلك بـ ${emoji}`);
        return true;
    }

    if (cmdBase === 'وضع_خاص') {
        st.mode = 'private'; saveSettings();
        await reply('🔒 تم تفعيل *الوضع الخاص*.\nبوتك الآن يستجيب لك ولنخبتك فقط' + (st.mods.length ? ` (${st.mods.length} نخبة).` : '.\nلإضافة نخبة: `.نخبة_بوتي @منشن`'));
        return true;
    }

    if (cmdBase === 'وضع_عام') {
        st.mode = 'public'; saveSettings();
        await reply('🌐 تم تفعيل *الوضع العام*.\nبوتك الآن يستجيب للجميع.');
        return true;
    }

    if (cmdBase === 'اعادة_تشغيل') {
        await reply('🔄 جاري إعادة تشغيل بوتك... سيعود خلال ثوانٍ.');
        if (entry) entry.connectedAt = Date.now();
        setTimeout(() => { try { sock.end(new Error('restart')); } catch (e) {} }, 1500);
        return true;
    }

    if (cmdBase === 'اسم_البوت') {
        const rawText = msg.message?.conversation || msg.message?.extendedTextMessage?.text || msg.message?.imageMessage?.caption || msg.message?.videoMessage?.caption || '';
        const name = rawText.trim().replace(/^\S+\s*/, '').replace(/\s+/g, ' ').trim();
        if (!name) {
            await reply(`✏️ *اسم البوت:*\n\n> الاسم الحالي: ${st.name || 'الافتراضي'}\n\nللتغيير: \`.اسم_البوت <الاسم الجديد>\``);
            return true;
        }
        if (name.length > 40) { await reply('⚠️ الاسم طويل، الحد الأقصى 40 حرفاً.'); return true; }
        st.name = name; saveSettings();
        await reply(`✅ تم تغيير اسم بوتك إلى: ${name}\nسيظهر الاسم الجديد في جميع الاستمارات.`);
        return true;
    }

    if (cmdBase === 'صورة_البوت') {
        try {
            const unwrap = (m) => m?.ephemeralMessage?.message || m?.viewOnceMessage?.message || m?.viewOnceMessageV2?.message || m?.viewOnceMessageV2Extension?.message || m?.documentWithCaptionMessage?.message || m;
            const kindOf = (m) => m?.imageMessage ? 'image' : (m?.videoMessage || (m?.documentMessage && (m.documentMessage.mimetype || '').startsWith('video/'))) ? 'video' : (m?.documentMessage && (m.documentMessage.mimetype || '').startsWith('image/')) ? 'image' : '';
            const own = unwrap(msg.message);
            const ctxInfo = own?.extendedTextMessage?.contextInfo || own?.imageMessage?.contextInfo || own?.videoMessage?.contextInfo || own?.documentMessage?.contextInfo || {};
            let target = own, kind = kindOf(own);
            if (!kind) { target = unwrap(ctxInfo.quotedMessage); kind = kindOf(target); }
            if (!kind) {
                await reply('📌 رد على صورة أو فيديو بكلمة `.صورة_البوت` أو أرسل الصورة/الفيديو وفي وصفه `.صورة_البوت` لتغيير استمارة `.بوت` الخاصة ببوتك.');
                return true;
            }
            const buf = await downloadMediaMessage({ key: msg.key, message: target }, 'buffer', {}, { logger: pino({ level: 'silent' }), reuploadRequest: sock.updateMediaMessage });
            if (!buf || !buf.length) throw new Error('empty media');
            fs.mkdirSync(MEDIA_DIR, { recursive: true });
            const ext = kind === 'image' ? 'jpg' : 'mp4';
            for (const e of ['jpg', 'mp4']) fs.rmSync(path.join(MEDIA_DIR, `${owner}.${e}`), { force: true });
            const file = path.join(MEDIA_DIR, `${owner}.${ext}`);
            fs.writeFileSync(file, buf);
            st.media = kind; st.mediaFile = file; saveSettings();
            await reply(`✅ تم تغيير ${kind === 'image' ? 'صورة' : 'فيديو'} استمارة \`.بوت\` الخاصة ببوتك.`);
        } catch (e) {
            console.error('خطأ تغيير صورة البوت المنصّب:', e?.message || e);
            await reply('❌ فشل تغيير الصورة/الفيديو، تأكد أنه صالح وأعد المحاولة.');
        }
        return true;
    }

    if (cmdBase === 'حذف_بوتي') {
        const arg = cmd.split(' ').slice(1).join(' ').trim();
        if (arg !== 'تأكيد' && arg !== 'تاكيد') {
            await reply('⚠️ سيتم فصل بوتك وحذف جلسته نهائياً.\nللتأكيد اكتب: `.حذف_بوتي تأكيد`');
            return true;
        }
        await reply('🗑️ تم حذف بوتك. يمكنك التنصيب من جديد بـ `.تنصيب` من البوت الرئيسي.');
        setTimeout(() => { removeSub(owner); }, 1500);
        return true;
    }

    // ----- نخبة_بوتي
    const args = cmd.split(' ').slice(1).join(' ').trim();
    const ctx = msg.message?.extendedTextMessage?.contextInfo || {};
    const isRemove = /^(حذف|ازالة|إزالة|ازاله)(\s|$)/.test(args.replace(/[أإآا]/g, 'ا')) || /^(حذف|ازالة|ازاله)(\s|$)/.test(args);
    let target = '', targetLid = '';
    const targetJid = ctx.mentionedJid?.[0] || ctx.participant;
    if (targetJid) ({ num: target, lid: targetLid } = await eliteTarget(sock, msg, from, targetJid));
    // من أُضيف سابقاً بمعرّفه المخفي يُعرف به
    if (targetLid && !st.mods.includes(target)) target = st.mods.find((n) => n === targetLid || st.lids?.[n] === targetLid) || target;

    if (!target) {
        if (args && !/^(حذف|ازالة|إزالة|ازاله)$/.test(args)) { await reply('⚠️ رد على رسالة الشخص أو اعمل له منشن.\nمثال: `.نخبة_بوتي @منشن`'); return true; }
        if (isRemove) { await reply('⚠️ حدد من تريد إزالته: `.نخبة_بوتي حذف @منشن` أو بالرد على رسالته.'); return true; }
        const list = st.mods.length ? st.mods.map((n, i) => `> ${i + 1}. ${n}`).join('\n') : '> لا يوجد أحد في النخبة حالياً';
        await reply(`👥 *نخبة بوتك (${st.mods.length}):*\n\n${list}\n\nللإضافة: \`.نخبة_بوتي @منشن\`\nللحذف: \`.نخبة_بوتي حذف @منشن\``);
        return true;
    }

    if (target === owner) { await reply('⚠️ هذا أنت، أنت صاحب البوت أصلاً.'); return true; }

    if (isRemove) {
        if (!st.mods.includes(target)) { await reply('⚠️ هذا الشخص ليس ضمن نخبتك.'); return true; }
        st.mods = st.mods.filter(n => n !== target); delete st.lids?.[target]; saveSettings();
        await reply(`➖ تمت إزالة ${target} من نخبة بوتك.`);
        return true;
    }

    if (st.mods.includes(target)) { await reply('⚠️ هذا الشخص مضاف مسبقاً في النخبة.'); return true; }
    if (st.mods.length >= 20) { await reply('❌ الحد الأقصى للنخبة 20.'); return true; }
    st.mods.push(target); if (targetLid) (st.lids ||= {})[target] = targetLid; saveSettings();
    await reply(`✅ تمت إضافة ${target} إلى نخبة بوتك.\nيستطيع استخدام البوت حتى في الوضع الخاص.`);
    return true;
}

// ترجع true إذا عالجت الأمر. تُستدعى من index.js
export async function handleSubBotCommand({ sock, msg, from, sender, cmd, cmdBase, isDev }) {
    if (await handleSub16({ sock, msg, from, sender, cmd, cmdBase, isDev })) return true;

    const isTansib = cmdBase === 'تنصيب';
    const isCancel = cmdBase === 'الغاء_تنصيب';
    const isList = cmdBase === 'قائمة_التنصيب';
    const isSection = cmdBase === '12';
    const isSetMax = cmdBase === 'عدد_المنصبين';
    if (!isTansib && !isCancel && !isList && !isSection && !isSetMax) return false;

    const reply = (text, mentions) => sock.sendMessage(from, { text: styledFor(SUB_FORMS, cmdBase, text), ...(mentions ? { mentions } : {}) }, { quoted: msg });

    if (isSection) { const secText = SECTION_TEXT.replace('__MAX__', MAX_SUBBOTS); const pp = await ppOf(sock, sender); if (!(await sendSectionWithButtons(sock, from, secText, pp, sender))) await sock.sendMessage(from, { ...(await gifMedia({ url: pp })), caption: secText, mentions: [sender] }, { quoted: msg }).catch(() => reply(secText)); return true; }

    // التنصيب يعمل من البوت الرئيسي فقط (يمنع التنصيب المتسلسل)
    if (sock.isSubBot) {
        await reply('⚠️ التنصيب متاح من البوت الرئيسي فقط.');
        return true;
    }

    if (isSetMax) {
        if (!isDev) { await reply('❌ هذا الأمر مخصص للمطور فقط!'); return true; }
        if (sock.isSubBot) { await reply('⚠️ هذا الأمر متاح من البوت الرئيسي فقط.'); return true; }
        const arg = cmd.split(' ').slice(1).join('').replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[^0-9]/g, '');
        if (!arg) { await reply(`📲 عدد المنصّبين الحالي: ${MAX_SUBBOTS}\n🟢 المنصّب فعلياً: ${subs.size}\n\nلتغييره اكتب: \`.عدد_المنصبين 20\``); return true; }
        const n = parseInt(arg, 10);
        if (n > 1000) { await reply('⚠️ الحد الأعلى المسموح 1000.'); return true; }
        setMaxSubbots(n);
        await reply(`✅ تم تغيير عدد الهواتف المنصّبة إلى: ${n}\n🟢 المنصّب حالياً: ${subs.size}`);
        return true;
    }

    if (isList) {
        if (!isDev) { await reply('❌ هذا الأمر مخصص للمطور فقط!'); return true; }
        if (subs.size === 0) { await reply(`📋 لا توجد بوتات منصّبة حالياً.\n🔢 المتاح: ${MAX_SUBBOTS}`); return true; }
        const lines = [...subs.values()].map((e, i) => `> ${i + 1}. ${e.number} ${e.connected ? '🟢 يعمل' : '🟡 بانتظار الربط'}`);
        await reply(`📋 *البوتات المنصّبة (${subs.size}/${MAX_SUBBOTS}):*\n\n${lines.join('\n')}`);
        return true;
    }

    // تحديد الرقم: العضو العادي رقمه فقط، والمطور يقدر يكتب رقماً
    const argNum = cmd.split(' ').slice(1).join('').replace(/[^0-9]/g, '');
    // رقم صاحب الطلب: من المعرّف المباشر، وإن كان @lid (مجموعات/حسابات جديدة) نأخذ رقمه الحقيقي من بيانات الرسالة
    const pnOf = (j) => (typeof j === 'string' && j.endsWith('@s.whatsapp.net')) ? j.split('@')[0].split(':')[0].replace(/[^0-9]/g, '') : '';
    let senderNum = pnOf(sender);
    if (!senderNum) {
        const k = msg.key || {};
        for (const j of [k.participantPn, k.participantAlt, k.senderPn, k.remoteJidAlt, msg.participant_pn]) {
            senderNum = pnOf(j);
            if (senderNum) break;
        }
    }
    if (!senderNum) {
        try {
            const pn = await sock.signalRepository?.lidMapping?.getPNForLID?.(sender);
            senderNum = pnOf(pn) || String(pn || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
        } catch (e) {}
    }
    let number = argNum;
    if (senderNum && (!isDev || !argNum)) number = senderNum;

    if (isCancel) {
        if (!isDev) { await reply('❌ هذا الأمر مخصص للمطور فقط!'); return true; }
        const rawArg = cmd.split(' ').slice(1).join(' ').trim();
        if (['الكل', 'الجميع', 'all', '*'].includes(rawArg.toLowerCase())) {
            const all = [...subs.keys()];
            if (!all.length) { await reply('📋 لا توجد بوتات منصّبة لحذفها.'); return true; }
            for (const n of all) await removeSub(n);
            await reply(`🗑️ تم إلغاء جميع التنصيبات (${all.length}).`);
            return true;
        }
        if (!/^\d{8,15}$/.test(number) || !subs.has(number)) { await reply('⚠️ لا يوجد بوت منصّب على هذا الرقم.'); return true; }
        await removeSub(number);
        await reply(`🗑️ تم حذف البوت الخاص بالرقم ${number}.`);
        return true;
    }

    // ----- تنصيب -----
    if (installStopped) { await reply(`⚠️ ${INSTALL_STOP_MSG}`); return true; }
    if (blockedInstallGroups.has(from)) { await reply('⚠️ التنصيب ممنوع في هذه المجموعة.'); return true; }
    const choice = cmd.split(' ').slice(1).join(' ').trim();
    if (!choice) {
        const text = '📲 *اختر طريقة التنصيب:*';
        try {
            await sendImageWithButtons(sock, from, {
                image: 'https://i.ibb.co/3Y7vn8zZ/1001256689-1.png', text, gif: true,
                buttons: [{ text: 'عن طريق الواتساب', id: '.تنصيب واتساب' }, { text: 'عن طريق الموقع', id: '.تنصيب موقع' }]
            });
        } catch (e) {
            await reply(`${text}\n\n> \`.تنصيب واتساب\`\n> \`.تنصيب موقع\``);
        }
        return true;
    }
    if (choice === 'موقع') {
        await reply(SITE_URL ? `🌐 *التنصيب عن طريق الموقع:*\n${SITE_URL}` : '⚠️ رابط الموقع غير مضبوط بعد، استخدم `.تنصيب واتساب`.');
        return true;
    }

    if (!/^\d{8,15}$/.test(number)) {
        await reply('⚠️ اكتب الأمر مع رقمك وبرمز الدولة، مثال:\n`.تنصيب 962791234567`');
        return true;
    }
    const mainNum = (sock.user?.id || '').split(':')[0].split('@')[0];
    if (number === mainNum) { await reply('⚠️ هذا هو رقم البوت الرئيسي نفسه.'); return true; }

    const existing = subs.get(number);
    if (existing) {
        await reply(existing.connected
            ? '✅ بوتك منصّب ويعمل بالفعل.\nلحذفه تواصل مع المطور.'
            : '⏳ لديك محاولة ربط جارية، أدخل الكود الذي وصلك أو انتظر انتهاء مهلته (3 دقائق).');
        return true;
    }
    if (subs.size >= MAX_SUBBOTS) {
        await reply(`❌ تم الوصول للحد الأقصى من البوتات المنصّبة (${MAX_SUBBOTS}). حاول لاحقاً.`);
        return true;
    }

    await reply(`⏳ جاري تجهيز بوت للرقم ${number}...`);
    launch(number, {
        onCode: async (code) => {
            await sock.sendMessage(from, {
                text: `🔑 *كود الربط الخاص بك:*\n\nواتساب ← الأجهزة المرتبطة ← ربط جهاز ← الربط برقم الهاتف ثم أدخل الكود.\n⏱️ صلاحيته 3 دقائق.\n\n👇 الكود:`
            }, { quoted: msg });
            await sock.sendMessage(from, { text: code });
        },
        onConnected: () => sock.sendMessage(from, { text: `✅ تم تنصيب البوت بنجاح على الرقم ${number}!\nاكتب \`.بوت\` من حسابك لتجربته.\nلحذفه تواصل مع المطور.` }, { quoted: msg }).catch(() => {}),
        onFail: () => sock.sendMessage(from, { text: '❌ تعذر الحصول على كود الربط. تأكد من الرقم وحاول مرة أخرى.' }, { quoted: msg }).catch(() => {}),
        onTimeout: () => sock.sendMessage(from, { text: '⌛ انتهت مهلة الربط. أرسل `.تنصيب` للمحاولة من جديد.' }, { quoted: msg }).catch(() => {})
    });
    return true;
}

// ----- التنصيب من الموقع (website.js) -----
export function webStats() {
    const installed = [...subs.values()].filter(e => e.connected).length;
    const used = new Set([...subs.keys(), ...readList()]).size;
    return { max: MAX_SUBBOTS, installed, free: Math.max(0, MAX_SUBBOTS - used) };
}

// يبدأ تنصيباً جديداً. onState يستقبل: connected أو failed
export function webInstall(number, onState) {
    return new Promise((resolve, reject) => {
        if (installStopped) return reject(new Error(INSTALL_STOP_MSG));
        if (!startBotFn) return reject(new Error('البوت ما زال يبدأ، حاول بعد قليل.'));
        if (subs.has(number) || readList().includes(number)) return reject(new Error('هذا الرقم منصّب أو لديه محاولة ربط جارية.'));
        if (webStats().free < 1) return reject(new Error('اكتملت جميع الأماكن، حاول لاحقاً.'));
        fs.rmSync(path.join(SESSIONS_DIR, number), { recursive: true, force: true }); // بقايا محاولة لم تكتمل
        const fail = () => { onState('failed'); reject(new Error('تعذر الحصول على الكود. تأكد من الرقم وحاول مجدداً.')); };
        launch(number, { onCode: resolve, onConnected: () => onState('connected'), onFail: fail, onTimeout: fail });
    });
}
