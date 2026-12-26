// قسم صيانة البوت: فحص_البوت، نسخة_البيانات، استرجاع_البيانات
import fs from 'fs';
import path from 'path';
import { downloadMediaMessage } from '@whiskeysockets/baileys';

export const maintenanceCommandNames = ['فحص_البوت', 'نسخة_البيانات', 'استرجاع_البيانات'];

const DATA_FILES = [
    'bot_data.json', 'user_msgs.json', 'marriages.json', 'marriage_media.json', 'group_welcome.json', 'group_extra.json',
    'group_fun.json', 'group_detect.json', 'group_bots.json', 'banned_words.json', 'tasbeeh.json', 'khatma.json',
    'islamic_reminders.json', 'reminders.json', 'notes.json', 'subbots.json', 'subbots_settings.json', 'subbots_max.json',
    'subbots_pause.json', 'subbots_stopped_groups.json', 'install_stopped.json', 'database/emergency.json', 'database/guilds.json',
];
const PENDING = './restore_pending.json';

function writeFiles(files) {
    for (const name of DATA_FILES) {
        if (typeof files[name] !== 'string') continue;
        fs.mkdirSync(path.dirname(name), { recursive: true });
        fs.writeFileSync(name, files[name]);
    }
}

// يُطبَّق الاسترجاع عند بدء التشغيل قبل أن تقرأ بقية الأقسام ملفاتها
if (fs.existsSync(PENDING)) {
    try {
        writeFiles(JSON.parse(fs.readFileSync(PENDING, 'utf8')).files);
        fs.rmSync(PENDING);
        console.log('✅ تم استرجاع بيانات البوت');
    } catch (e) { console.error('تعذر استرجاع البيانات:', e.message); }
}

// آخر الأخطاء منذ بدء التشغيل
const errors = [];
const remember = (...parts) => {
    errors.push(parts.map((p) => String(p?.message || p)).join(' ').slice(0, 150));
    if (errors.length > 5) errors.shift();
};
const originalError = console.error.bind(console);
console.error = (...parts) => { remember(...parts); originalError(...parts); };
process.on('uncaughtExceptionMonitor', (e) => remember(e));
process.on('unhandledRejection', (e) => remember(e));

export async function handleMaintenanceCommand({ sock, msg, sender, cmd, cmdBase, isDev, reply }) {
    if (!maintenanceCommandNames.includes(cmdBase)) return false;
    if (sock.isSubBot || (!isDev && !msg.key.fromMe)) { await reply('❌ هذا الأمر للمطور فقط، ومن البوت الرئيسي.'); return true; }
    try {
        if (cmdBase === 'فحص_البوت') {
            const s = Math.floor(process.uptime());
            const memory = Math.round(process.memoryUsage().rss / 1024 / 1024);
            const list = errors.length ? errors.map((e) => `> • ${e}`).join('\n') : '> لا توجد أخطاء مسجلة';
            await sock.sendMessage(sender, { text: `🩺 *فحص البوت:*\n\n> ⏱️ مدة التشغيل: ${Math.floor(s / 3600)} ساعة و ${Math.floor(s / 60) % 60} دقيقة\n> 💾 الذاكرة: ${memory} MB\n\n*آخر الأخطاء:*\n${list}` });
            await reply('✅ أرسلت نتيجة الفحص على الخاص.');
            return true;
        }

        if (cmdBase === 'نسخة_البيانات') {
            const files = {};
            for (const name of DATA_FILES) if (fs.existsSync(name)) files[name] = fs.readFileSync(name, 'utf8');
            if (!Object.keys(files).length) { await reply('⚠️ لا توجد بيانات لحفظها.'); return true; }
            await sock.sendMessage(sender, { document: Buffer.from(JSON.stringify({ date: new Date().toISOString(), files })), mimetype: 'application/json', fileName: 'bot-data-backup.json', caption: `💾 نسخة بيانات البوت (${Object.keys(files).length} ملف)\nلا ترسلها لأحد.` });
            await reply('✅ أرسلت نسخة البيانات على الخاص.');
            return true;
        }

        // استرجاع_البيانات
        const context = msg.message?.extendedTextMessage?.contextInfo;
        const quoted = context?.quotedMessage;
        const message = quoted?.documentWithCaptionMessage?.message || quoted;
        if (!message?.documentMessage || !/(تأكيد|تاكيد)$/.test(cmd)) {
            await reply('⚠️ سيتم استبدال البيانات الحالية.\nرد على ملف النسخة بـ `.استرجاع_البيانات تأكيد`');
            return true;
        }
        const buffer = await downloadMediaMessage({ key: { ...msg.key, id: context.stanzaId }, message }, 'buffer', {}, { reuploadRequest: sock.updateMediaMessage });
        const { files } = JSON.parse(buffer.toString('utf8'));
        const names = Object.keys(files || {}).filter((n) => DATA_FILES.includes(n));
        if (!names.length) throw new Error('not a backup');
        for (const n of names) JSON.parse(files[n]);
        fs.writeFileSync(PENDING, JSON.stringify({ files }));
        await reply('✅ النسخة سليمة. أعد تشغيل البوت ليتم استرجاع البيانات.');
    } catch (e) {
        console.error('خطأ صيانة البوت:', e?.message || e);
        await reply('❌ تعذر تنفيذ الأمر. تأكد أن الملف نسخة بيانات سليمة.').catch(() => {});
    }
    return true;
}
