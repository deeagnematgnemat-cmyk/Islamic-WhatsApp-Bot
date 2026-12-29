// استمارة ردود الأوامر القصيرة: العضو ثم بواسطة ثم الحالة. القوائم والنصوص الطويلة تبقى كما هي
import { AsyncLocalStorage } from 'async_hooks';

const scope = new AsyncLocalStorage();

// علامات تدل على أن الرسالة مزخرفة من قبل
const DECORATED = /[╭╔┏┌╎┊『˼꧁]|❐═|═━/;
// أوامر القوائم تبقى كما هي، و«خفي» يُرسل كما كتبه المستخدم
const SKIP = /^(خفي|قائمة|عرض|توب|سجل)|الاغنياء/;

const TITLES = {
    'رفع': ['👑', 'تَـرْقِـيَـةٌ إِلَـى الإِشْـرَاف'], 'ترقية': ['👑', 'تَـرْقِـيَـةٌ إِلَـى الإِشْـرَاف'], 'ارفعني': ['👑', 'تَـرْقِـيَـةٌ إِلَـى الإِشْـرَاف'],
    'تنزيل': ['📉', 'إِزَالَـةُ الإِشْـرَاف'], 'ازل': ['📉', 'إِزَالَـةُ الإِشْـرَاف'],
    'طرد': ['🚫', 'طَـرْدُ عُـضْـو'], 'بوم': ['💣', 'إِخْـلَاءُ الـمَـجْـمُـوعَـة'],
    'كتم': ['🔇', 'كَـتْـمُ عُـضْـو'], 'الغاء_كتم': ['🔊', 'فَـكُّ الـكَـتْـم'], 'فك_كتم': ['🔊', 'فَـكُّ الـكَـتْـم'],
    'اضف_انذار': ['⚠️', 'إِضَـافَـةُ إِنْـذَار'], 'ازل_انذار': ['✅', 'إِزَالَـةُ إِنْـذَار'], 'انذاراتي': ['📊', 'الإِنْـذَارَات'],
    'حذف': ['🗑️', 'حَـذْفُ رِسَـالَـة'], 'مسح': ['🗑️', 'حَـذْفُ رِسَـالَـة'],
    'تفعيل ادمن': ['🟢', 'تَـفْـعِـيـلُ وَضْـعِ الأَدْمِـن'], 'توقيف ادمن': ['🔴', 'إِيـقَـافُ وَضْـعِ الأَدْمِـن'],
    'تفعيل ترحيب': ['👋', 'تَـفْـعِـيـلُ الـتَّـرْحِـيـب'], 'توقيف ترحيب': ['👋', 'إِيـقَـافُ الـتَّـرْحِـيـب'],
    'تفعيل توديع': ['👋', 'تَـفْـعِـيـلُ الـتَّـوْدِيـع'], 'توقيف توديع': ['👋', 'إِيـقَـافُ الـتَّـوْدِيـع'],
    'تفعيل_كشف_المحذوف': ['🟢', 'تَـفْـعِـيـلُ كَـشْـفِ الـمَـحْـذُوف'], 'توقيف_كشف_المحذوف': ['🔴', 'إِيـقَـافُ كَـشْـفِ الـمَـحْـذُوف'],
    'تفعيل_كشف_المعدل': ['🟢', 'تَـفْـعِـيـلُ كَـشْـفِ الـمُـعَـدَّل'], 'توقيف_كشف_المعدل': ['🔴', 'إِيـقَـافُ كَـشْـفِ الـمُـعَـدَّل'],
    'نخبة_بوتي': ['👑', 'إِضَـافَـةٌ إِلَـى الـنُّـخْـبَـة'], 'نخبة_بوتي حذف': ['♟️', 'إِزَالَـةٌ مِـنَ الـنُّـخْـبَـة'],
    'اضافة_مطور': ['⚙️', 'إِضَـافَـةُ مُـطَـوِّر'], 'حذف_مطور': ['⚙️', 'إِزَالَـةُ مُـطَـوِّر'],
    'انسحب': ['🚪', 'إِلْـغَـاءُ الـفَـعَـالِـيَـة'],
};

const NON_JOIN = new Set('اأإآدذرزوؤةىء');
const isLetter = (ch) => !!ch && /[\u0621-\u064A]/.test(ch);
const tatweel = (s) => [...s].map((ch, i, a) =>
    isLetter(ch) && !NON_JOIN.has(ch) && isLetter(a[i + 1]) && !(ch === 'ل' && 'اأإآ'.includes(a[i + 1])) ? ch + 'ـ' : ch).join('');
const norm = (s) => s.replace(/[أإآ]/g, 'ا');
const digits = (j) => String(j || '').split('@')[0].split(':')[0];

export const runWithDecor = (fn) => scope.run({ head: null }, fn);

export function setDecorCommand(body, msg, sender) {
    const store = scope.getStore();
    if (!store) return;
    const [first = '', second = ''] = norm(String(body).replace(/^\./, '').trim()).split(/\s+/);
    if (!first || SKIP.test(first)) { store.head = null; return; }
    const two = `${first} ${second}`;
    const word = Object.hasOwn(TITLES, two) || /^(تفعيل|توقيف)$/.test(first) && second ? two : first;
    const [icon, title] = Object.hasOwn(TITLES, word) ? TITLES[word] : ['✨', tatweel(word.replace(/_/g, ' '))];
    const info = msg?.message?.extendedTextMessage?.contextInfo;
    store.head = { icon, title, sender, target: info?.mentionedJid?.[0] || info?.participant };
}

// ترجع null إذا كانت الرسالة قائمة أو نصاً طويلاً أو مزخرفة: تُرسل كما هي
export function buildForm(text, mentions, head) {
    const raw = String(text ?? '').trim();
    const lines = raw.split('\n').filter((l) => l.trim());
    if (!/[\u0621-\u064A]/.test(raw) || DECORATED.test(raw) || lines.length > 3) return null;
    if (/^\s*(>\s*)?([0-9]+[.)\-]|[•◦▪●])\s/m.test(raw) || (raw.match(/@\d+/g) || []).length > 1) return null;

    // صاحب الأمر هو «بواسطة»، والمقصود بالأمر هو «العضو»
    const inText = /@(\d{5,})|(?<![\d@])(\d{8,15})(?!\d)/.exec(raw);
    const number = inText?.[1] || inText?.[2];
    const about = /عضو|الشخص|نخب|مشرف|طرد|رفع|كتم|انذار|إنذار/.test(raw);
    let member = (mentions || []).find((j) => digits(j) === number)
        || (number || about ? head.target : undefined)
        || (mentions || []).find((j) => j !== head.sender);
    if (!member && number) member = inText[1] ? number + '@s.whatsapp.net' : null;

    let status = raw;
    if (inText) {
        status = status.replace(inText[0], (m, at) => {
            const before = raw.slice(0, at).trim(), after = raw.slice(at + m.length).replace(/^[\s.!*]+/, '');
            return !before || !after || /(العضو|يا|^\P{L}+)$/u.test(before) ? '' : 'العضو';
        });
    }
    status = status.replace(/^[^\u0621-\u064Aa-zA-Z0-9*`.\n]+/, '').replace(/[ \t]{2,}/g, ' ').replace(/ +([.!،])/g, '$1').trim();

    const memberTag = member ? `@${digits(member)}` : number;
    const rows = [
        memberTag && `👤 ⌯ العضو ↞ ${memberTag}`,
        `👑 ⌯ بواسطة ↞ @${digits(head.sender)}`,
        `✨ ⌯ الحالة ↞ ${status}`
    ].filter(Boolean).join('\n');
    const alert = /^\s*(⚠️|❌|📌|⏳)/.test(raw);
    return {
        text: `╭━━━〔 ${alert ? '🔔' : head.icon} 〕━━━╮\n『 ${alert ? 'تَـنْـبِـيـه' : head.title} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n«${rows}»\n\n❐═━━━═╊⊰🍷⊱╉═━━━═❐\n\n『✦』 𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉 『✦』`,
        mentions: [...new Set([...(mentions || []), head.sender, member].filter(Boolean))]
    };
}

// يجب تركيبها بعد بقية أغلفة sendMessage
export function enableDecor(sock) {
    const origSend = sock.sendMessage.bind(sock);
    sock.sendMessage = (jid, content, options) => {
        const head = scope.getStore()?.head;
        if (head && typeof content?.text === 'string') {
            const form = buildForm(content.text, content.mentions, head);
            if (form) content = { ...content, ...form };
        }
        return origSend(jid, content, options);
    };
}
