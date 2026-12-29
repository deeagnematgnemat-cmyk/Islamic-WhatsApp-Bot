// الاستمارة المزخرفة الموحّدة لردود الأوامر
const NON_JOIN = new Set('اأإآدذرزوؤةىء');
const isLetter = (ch) => !!ch && /[\u0621-\u064A]/.test(ch);
const tatweel = (s) => [...s].map((ch, i, a) =>
    isLetter(ch) && !NON_JOIN.has(ch) && isLetter(a[i + 1]) && !(ch === 'ل' && 'اأإآ'.includes(a[i + 1])) ? ch + 'ـ' : ch).join('');

// عنوان قديم في أول سطر (إيموجي + *عنوان*) نحذفه حتى لا يتكرر مع عنوان الاستمارة
const OLD_TITLE = /^[^\u0621-\u064Aa-zA-Z0-9\n*]*\*[^*\n]+\*:?[ \t]*\n+/;

export function styled(icon, title, text) {
    const raw = String(text ?? '');
    if (!raw.trim() || /╭━|❐═/.test(raw)) return raw;   // مزخرف أصلاً
    const body = raw.replace(OLD_TITLE, '').trim();
    return `╭━━━〔 ${icon} 〕━━━╮\n『 ${tatweel(title)} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n«${body}»\n\n❐═━━━═╊⊰🍷⊱╉═━━━═❐`;
}

// يختار العنوان حسب اسم الأمر، ويترك النص كما هو إن لم يكن الأمر في القائمة
export function styledFor(forms, name, text) {
    const f = Object.hasOwn(forms, name) ? forms[name] : null;
    return f ? styled(f[0], f[1], text) : text;
}

// رسائل التنبيه والخطأ وطريقة الاستخدام
export function styledAlert(text, icon = '🔔', title = 'تنبيه') {
    return /^\s*(📌|⚠️|❌|⏳)/.test(String(text ?? '')) ? styled(icon, title, text) : text;
}
