// زخرفة ردود الأوامر التي تخرج ككتابة عادية (الردود المزخرفة أصلاً تبقى كما هي)
import { AsyncLocalStorage } from 'async_hooks';

const scope = new AsyncLocalStorage();

const NON_JOIN = new Set('اأإآدذرزوؤةىء');
const isLetter = (ch) => !!ch && /[\u0621-\u064A]/.test(ch);
const tatweel = (s) => [...s].map((ch, i, a) =>
    isLetter(ch) && !NON_JOIN.has(ch) && isLetter(a[i + 1]) && !(ch === 'ل' && 'اأإآ'.includes(a[i + 1])) ? ch + 'ـ' : ch).join('');

// علامات تدل على أن الرسالة مزخرفة من قبل
const DECORATED = /[╭╔┏┌╎┊『˼꧁]|❐═|═━/;
// لا تُزخرف: الكلام يُرسل كما كتبه المستخدم
const SKIP_COMMANDS = new Set(['خفي']);

// إيموجي الاستمارة حسب نوع الأمر
const ICONS = [
    [/قفل|غلق/, '🔒'], [/فتح/, '🔓'], [/طرد|بوم|حظر/, '🚫'], [/انذار/, '⚠️'], [/كتم/, '🔇'],
    [/رفع|ترقي|تنزيل|ازل|ادمن|مشرف/, '👑'], [/ترحيب|توديع/, '👋'], [/حذف|مسح|محذوف|معدل/, '🗑️'],
    [/منشن|الكل/, '📣'], [/قوانين/, '📜'], [/نقاط|بنك|رصيد|راتب|تحويل|اغنياء|سرق|متجر|شراء|مزاد/, '💰'],
    [/توب|ترتيب|مستو|تفاعل/, '🏆'], [/قر[اآ]ن|سور|[اآ]ي[ةه]|حديث|دعاء|اذكار|ذكر|صلا|تفسير/, '🕌'],
    [/ذكاء|سؤال|اسال/, '🤖'], [/تحميل|يوتيوب|تيك|انستا|اغني|فيديو|صوت|بحث/, '📥'],
    [/ملصق|ستكر|صور/, '🖼️'], [/لعب|فعالي|لغز|تخمين|ترتيب|تفكيك|عكس|اكمل|كتاب|انمي/, '🎮'],
    [/طقس/, '🌤️'], [/ترجم/, '🌐'], [/مطور|بوت|تنصيب|فرعي/, '⚙️'],
];

export function decorate(text, icon, title) {
    const raw = String(text ?? '');
    if (!/[\u0621-\u064A]/.test(raw) || DECORATED.test(raw)) return raw;   // روابط وأكواد تبقى قابلة للنسخ
    return `╭━━━〔 ${icon} 〕━━━╮\n『 ${tatweel(title)} 』\n╰━━━〔 ⚜️ 〕━━━╯\n\n«${raw.trim()}»\n\n❐═━━━═╊⊰🍷⊱╉═━━━═❐\n\n『✦』 𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉 『✦』`;
}

export const runWithDecor = (fn) => scope.run({ head: null }, fn);

export function setDecor(icon, title) {
    const store = scope.getStore();
    if (store) store.head = { icon, title };
}

// العنوان والإيموجي من اسم الأمر الذي كتبه المستخدم
export function setDecorCommand(body) {
    const store = scope.getStore();
    if (!store) return;
    const [first = '', second = ''] = String(body).replace(/^\./, '').trim().split(/\s+/);
    // أوامر من كلمتين مثل: تفعيل ترحيب
    const word = /^(تفعيل|توقيف|[اإ]يقاف)$/.test(first) && second ? `${first} ${second}` : first;
    if (!word || SKIP_COMMANDS.has(word)) { store.head = null; return; }
    const icon = ICONS.find(([re]) => re.test(word))?.[1] || '✨';
    store.head = { icon, title: word.replace(/_/g, ' ') };
}

// يجب تركيبها بعد بقية أغلفة sendMessage
export function enableDecor(sock) {
    const origSend = sock.sendMessage.bind(sock);
    sock.sendMessage = (jid, content, options) => {
        const head = scope.getStore()?.head;
        if (head && content && typeof content === 'object') {
            const key = typeof content.text === 'string' ? 'text' : typeof content.caption === 'string' ? 'caption' : null;
            if (key) {
                const alert = /^\s*(⚠️|❌|📌|⏳)/.test(content[key]);
                content = { ...content, [key]: decorate(content[key], alert ? '🔔' : head.icon, alert ? 'تنبيه' : head.title) };
            }
        }
        return origSend(jid, content, options);
    };
}
