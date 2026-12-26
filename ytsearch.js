// ============ ytsearch.js : تنزيل رابط يوتيوب عبر «.حمل» (اختيار جودة ← تنزيل) ============
import { sendCardWithButtons, selectButton } from './menu.js';
import {
    withSlot, getVideoInfo, downloadYt, fetchThumb,
    parseYtInput, isYtId, isQuality, fmtDuration, fmtViews
} from './lib/dl.js';

// ---------------------------------------------------------------- الهوية (غيّرها من هنا فقط)
const DEV = 'Eren';
const CMD = '.حمل';

// ---------------------------------------------------------------- التصميم (نفس أسلوب باقي الأقسام: عنوان + سطور > ↞)
const row = (emoji, label, value) => `> ${emoji} ${label} ↞ ${value}`;
// title: عنوان القسم | blocks: مجموعات سطور تُفصل بسطر فارغ | note: ملاحظة أخيرة
const frame = (title, blocks, note) => [title, '', ...blocks.map((b) => b.join('\n') + '\n'), ...(note ? [note] : [])].join('\n').trim();

// يمنع رموز تنسيق واتساب داخل عناوين الفيديوهات ويقصّ الطويل
const clean = (s) => String(s || '').replace(/[*_~`\r\n\t]+/g, ' ').replace(/\s+/g, ' ').trim();
const cut = (s, n) => { const t = clean(s); return t.length > n ? t.slice(0, n).trim() : t; };

const USAGE = `📌 *الاستخدام:*\n\`${CMD} رابط يوتيوب\`\nأو رد على رسالة فيها رابط يوتيوب.`;

// ---------------------------------------------------------------- الجودات
const QUALITY_ROWS = [
    { q: '360', emoji: '🎥', label: '360p', desc: 'جودة عادية' },
    { q: '480', emoji: '🎥', label: '480p', desc: 'جودة متوسطة' },
    { q: '720', emoji: '🎥', label: '720p', desc: 'جودة عالية' },
    { q: '1080', emoji: '🎥', label: '1080p', desc: 'جودة فائقة' },
    { q: 'mp3', emoji: '🎧', label: 'صوت MP3', desc: 'تحميل صوت فقط' }
];

// ---------------------------------------------------------------- الخطوة 2: اختيار الجودة
async function stepQuality(c, id) {
    if (!isYtId(id)) return c.reply(USAGE);
    const info = await getVideoInfo(id);
    const meta = [row('📛', 'العنوان', cut(info.title, 50))];
    if (info.channel) meta.push(row('📺', 'القناة', cut(info.channel, 30)));
    if (info.duration) meta.push(row('⏱️', 'المدة', fmtDuration(info.duration)));
    const text = frame('🎥 *اخْـتَـرْ الـجَـوْدَةَ:*', [
        meta,
        QUALITY_ROWS.map((r) => row(r.emoji, r.label, r.desc))
    ], '💡 اضغط زر «اختر الجودة» بالأسفل.\n📲 الفيديو يصلك مقطعاً جاهزاً للتشغيل في واتساب.');
    const button = selectButton('🎥 اختر الجودة', [{
        title: 'الجودة',
        rows: QUALITY_ROWS.map((r) => ({
            header: '',
            title: `${r.emoji} ${r.label}`,
            description: r.desc,
            id: `${CMD} ~q ${id} ${r.q}`
        }))
    }]);
    const image = await fetchThumb(id);
    const ok = await sendCardWithButtons(c.sock, c.from, {
        title: '', subtitle: '', image, text, footer: DEV,
        mentionJid: c.sender, extraButtons: [button]
    });
    if (!ok) await c.reply(`${text}\n\n⚠️ تعذر عرض الأزرار، حاول مرة أخرى.`);
}

// ---------------------------------------------------------------- الخطوة 3: التنزيل والإرسال
const fmtSize = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');

async function stepDownload(c, id, quality) {
    if (!isYtId(id) || !isQuality(quality)) return c.reply(USAGE);
    const audio = quality === 'mp3';

    await c.reply(frame('⏳ *جَـارِي الـتَّـحْـمِـيـلِ...*', [[
        row(audio ? '🎧' : '🎥', 'النوع', audio ? 'صوت MP3' : `فيديو ${quality}p`),
        row('⚡', 'الحالة', 'يتم التجهيز، لحظات من فضلك')
    ]]));

    // الفيديو الطويل يصل على أجزاء متتالية، كل جزء يُرسل فور تجهيزه
    let single = null;
    const onPart = async (p) => {
        if (p.count === 1) { single = p; return; }
        const label = `📦 الجزء ${p.index}/${p.count}`;
        if (audio) await c.media({ audio: p.buffer, mimetype: p.mime, fileName: p.fileName });
        else await c.media({ video: p.buffer, mimetype: 'video/mp4', caption: label });
    };

    const r = await withSlot(() => downloadYt(id, quality, { onPart }));

    const done = frame('✅ *تَـمَّ الـتَّـحْـمِـيـلُ:*', [[
        row('📛', 'العنوان', cut(r.info.title, 50)),
        row(audio ? '🎧' : '🎥', 'الصيغة', audio ? (r.mime === 'audio/mpeg' ? 'MP3' : 'M4A') : `${quality}p`),
        row('📦', 'الحجم', fmtSize(r.size))
    ]], `🤖 ${DEV}`);

    if (!single) await c.reply(done);
    else if (audio) {
        await c.media({ audio: single.buffer, mimetype: single.mime, fileName: single.fileName });
        await c.reply(done);
    } else {
        // دائماً كفيديو جاهز للتشغيل في واتساب (بدون إرساله كملف)
        await c.media({ video: single.buffer, mimetype: 'video/mp4', caption: done });
    }
}

// ---------------------------------------------------------------- نقطة الدخول (يستدعيها .حمل)
export async function cmdYtSearch(c) {
    const a = String(c.args || '').trim();

    let m = /^~v\s+([\w-]{11})\s*$/.exec(a);
    if (m) return stepQuality(c, m[1]);

    m = /^~q\s+([\w-]{11})\s+(\w+)\s*$/.exec(a);
    if (m) return stepDownload(c, m[1], m[2].toLowerCase());

    const direct = parseYtInput(a);
    if (direct) return stepQuality(c, direct.id);
    return c.reply(USAGE);
}

export const _internal = { frame, row, QUALITY_ROWS, clean, cut };
