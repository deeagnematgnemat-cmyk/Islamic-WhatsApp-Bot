import { decorate } from './decor.js';
// ============ .تعديل_الاستمارات : تغيير اسم النقابة وإيموجي النقابة فقط ============
const MAX_FORMS = 100;
const IDLE_MS = 30 * 60 * 1000;
const sessions = new Map();
const ownIds = new Set();   // رسائل هذه الأداة نفسها حتى لا تُحسب استمارات

const keyOf = (sock, from, sender) => `${sock.user?.id || ''}|${from}|${sender}`;

const segmenter = new Intl.Segmenter('ar', { granularity: 'grapheme' });
const graphemes = (s) => [...segmenter.segment(s)].map((x) => x.segment);
const isEmoji = (g) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(g);
const emojiKey = (g) => g.replace(/\uFE0F/g, '');
const SKIP = /^[\s*_~`\u200B-\u200F\u2060-\u2069]+$/;
const BRACKET = /^[\p{Ps}\p{Pe}\p{Pi}\p{Pf}⊰⊱˼˹˻˺꧁꧂༺༻⤙⤚<>]$/u;
const LETTER = /[\p{Lu}\p{Ll}\p{Lt}\p{Lo}\p{N}]/u;

// هيكل النص: الحروف والأرقام فقط (يتجاهل الزخرفة والتطويل والتشكيل والخطوط المزخرفة)
function skeleton(text) {
    let out = '';
    const map = [];
    let i = 0;
    for (const ch of text) {
        for (let c of ch.normalize('NFKD').toLowerCase()) {
            if (c === 'ـ' || !LETTER.test(c)) continue;
            c = c.replace(/[أإآٱ]/, 'ا').replace('ى', 'ي');
            out += c;
            for (let k = 0; k < c.length; k++) map.push([i, i + ch.length]);
        }
        i += ch.length;
    }
    return { out, map };
}
const skel = (t) => skeleton(t).out;

// ---------- الإيموجي ----------
function bracketedEmoji(text) {
    const g = graphemes(text);
    const near = (i, step) => {
        for (let j = i + step; j >= 0 && j < g.length; j += step) {
            if (SKIP.test(g[j]) || isEmoji(g[j])) continue;
            return BRACKET.test(g[j]);
        }
        return false;
    };
    const count = new Map();
    g.forEach((x, i) => {
        if (!isEmoji(x) || !near(i, -1) || !near(i, 1)) return;
        const k = emojiKey(x);
        count.set(k, (count.get(k) || 0) + 1);
    });
    return [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
}

const replaceEmoji = (text, oldKey, neu) =>
    (oldKey ? graphemes(text).map((g) => (emojiKey(g) === oldKey ? neu : g)).join('') : text);

// ---------- اسم النقابة ----------
// يقص الزخرفة من الطرفين ويُبقي ما بين أول حرف وآخر حرف
function core(text) {
    const chars = [...text];
    const a = chars.findIndex((c) => LETTER.test(c) && c !== 'ـ');
    if (a < 0) return '';
    let b = chars.length - 1;
    while (b > a && !LETTER.test(chars[b])) b--;
    return chars.slice(a, b + 1).join('');
}

// يحذف كلمات مثل «نقابة / إدارة / مع تحيات» من أول الاسم حتى تبقى في الاستمارة
function cleanName(raw) {
    let name = core(raw);
    for (;;) {
        const first = name.split(/[\s:：|┊╎↜]+/)[0];
        if (!['مع', 'تحيات', 'اداره', 'ادارة', 'نقابة', 'نقابه'].map(skel).includes(skel(first))) return name;
        name = core(name.slice(first.length));
    }
}

const NOT_NAME = ['اعلان', 'استمارة', 'استماره', 'قوانين', 'نموذج', 'طلب'].map(skel);
const usable = (name) => {
    const s = skel(name);
    return s.length >= 2 && !NOT_NAME.some((w) => s.startsWith(w));
};

function candidates(form) {
    const lines = form.split('\n').filter((l) => skel(l));
    const found = [];
    const add = (raw, score, signature = false) => {
        const name = cleanName(raw);
        if (usable(name)) found.push({ name, score, signature });
    };
    lines.forEach((line, i) => {
        if (!skel(line).includes('تحيات')) return;
        // الاسم بعد «تحيات» في نفس السطر أو في السطر التالي
        const idx = line.search(/ت[ـ\p{M}]*ح[ـ\p{M}]*ي[ـ\p{M}]*ا[ـ\p{M}]*ت[ـ\p{M}]*/u);
        const rest = idx < 0 ? '' : line.slice(idx).replace(/^\S+/, '');
        if (cleanName(rest)) add(rest, 10, true);
        else if (lines[i + 1]) add(lines[i + 1], 10, true);
    });
    lines.forEach((line, i) => {
        for (const m of line.matchAll(/[『「【〔《«]([^『「【〔《«』」】〕》»]+)[』」】〕》»]/g)) {
            if (/[↜←:：=⇠↞][\s*_~]*$/.test(line.slice(0, m.index))) continue;   // قيمة خانة وليست اسم النقابة
            add(m[1], i >= lines.length - 3 ? 6 : 3);
        }
    });
    if (lines.length) add(lines[lines.length - 1], 2);
    return found;
}

export function detectNames(forms) {
    const total = new Map();
    const signed = new Map();
    for (const f of forms) {
        for (const c of candidates(f)) {
            const k = skel(c.name);
            const e = total.get(k) || { name: c.name, score: 0 };
            e.score += c.score;
            total.set(k, e);
            if (c.signature) signed.set(k, c.name);
        }
    }
    const best = [...total.values()].sort((a, b) => b.score - a.score)[0];
    if (best && !signed.size) signed.set(skel(best.name), best.name);
    return [...signed.values()];
}

function replaceName(text, oldNames, neu) {
    const { out, map } = skeleton(text);
    const ranges = [];
    const touches = (s) => LETTER.test(s) && s !== 'ـ';
    for (const old of [...oldNames].sort((a, b) => skel(b).length - skel(a).length)) {
        const needle = skel(old);
        if (!needle) continue;
        for (let at = out.indexOf(needle); at >= 0; at = out.indexOf(needle, at + 1)) {
            const start = map[at][0];
            const end = map[at + needle.length - 1][1];
            const before = [...text.slice(0, start).replace(/[ـ\p{M}]+$/u, '')].pop() || '';
            const after = [...text.slice(end).replace(/^[ـ\p{M}]+/u, '')][0] || '';
            if (touches(before) || touches(after) || text.slice(start, end).includes('\n')) continue;
            if (ranges.some(([s, e]) => start < e && end > s)) continue;
            ranges.push([start, end]);
        }
    }
    let result = text;
    for (const [s, e] of ranges.sort((a, b) => b[0] - a[0])) result = result.slice(0, s) + neu + result.slice(e);
    return { text: result, count: ranges.length };
}

export function editForm(form, { oldNames, newName, oldEmoji, fallbackEmoji, newEmoji }) {
    const target = oldEmoji || bracketedEmoji(form) || fallbackEmoji;
    const withEmoji = replaceEmoji(form, target, newEmoji);
    const named = replaceName(withEmoji, oldNames, newName);
    return { text: named.text, nameFound: named.count > 0, emojiFound: withEmoji !== form || target === emojiKey(newEmoji) };
}

// ---------- المحادثة ----------
async function say(sock, jid, content) {
    const messageId = '3EB0' + Math.random().toString(16).slice(2, 18).toUpperCase();
    ownIds.add(messageId);
    if (ownIds.size > 1000) ownIds.delete(ownIds.values().next().value);
    return sock.sendMessage(jid, content, { messageId });
}

function touch(key, s) {
    clearTimeout(s.timer);
    s.timer = setTimeout(() => sessions.delete(key), IDLE_MS);
    s.timer.unref?.();
}

function end(key) {
    clearTimeout(sessions.get(key)?.timer);
    sessions.delete(key);
}

export async function startFormsEdit({ sock, from, sender }) {
    const key = keyOf(sock, from, sender);
    end(key);
    const s = { step: 'collect', forms: [] };
    sessions.set(key, s);
    touch(key, s);
    await say(sock, from, { text: `📝 *تعديل الاستمارات*\n\nأرسل الاستمارات الآن (من 1 إلى ${MAX_FORMS})، كل استمارة في رسالة.\nعند الانتهاء اكتب: *تم*\nللإلغاء اكتب: *الغاء*` });
}

const emojiList = (forms) => [...new Set(forms.map(bracketedEmoji).filter(Boolean))];

function summary(s) {
    const emojis = s.oldEmoji ? [s.oldEmoji] : emojiList(s.forms);
    return `📋 عدد الاستمارات: ${s.forms.length}\n` +
        `🏷️ الاسم الحالي: ${s.oldNames.length ? s.oldNames.join(' ، ') : 'لم أتعرف عليه'}\n` +
        `🔣 الإيموجي الحالي: ${emojis.join(' ') || 'لم أتعرف عليه'}\n\n` +
        `أرسل الآن *اسم النقابة الجديد* كما تريد أن يظهر.\n\n` +
        `للتصحيح قبل ذلك أرسل:\nالقديم: الاسم الحالي\nايموجي: الإيموجي الحالي`;
}

async function finish(sock, from, s, newEmoji) {
    const count = new Map();
    for (const f of s.forms) { const e = bracketedEmoji(f); if (e) count.set(e, (count.get(e) || 0) + 1); }
    const fallbackEmoji = [...count].sort((a, b) => b[1] - a[1])[0]?.[0] || null;
    const noName = [], noEmoji = [], failed = [];
    for (let i = 0; i < s.forms.length; i++) {
        const r = editForm(s.forms[i], { oldNames: s.oldNames, newName: s.newName, oldEmoji: s.oldEmoji, fallbackEmoji, newEmoji });
        if (!r.nameFound) noName.push(i + 1);
        if (!r.emojiFound) noEmoji.push(i + 1);
        try {
            await say(sock, from, { text: r.text, ...(s.mentions[i]?.length ? { mentions: s.mentions[i] } : {}) });
        } catch (e) { failed.push(i + 1); }
        await new Promise((res) => setTimeout(res, 1200));   // مهلة حتى لا يحظر واتساب الرقم
    }
    let report = `✅ تم تعديل وإرسال ${s.forms.length - failed.length} من ${s.forms.length} استمارة.`;
    if (noName.length) report += `\n⚠️ لم أجد الاسم القديم في رقم: ${noName.join('، ')}`;
    if (noEmoji.length) report += `\n⚠️ لم أجد إيموجي النقابة في رقم: ${noEmoji.join('، ')}`;
    if (failed.length) report += `\n❌ تعذر إرسال رقم: ${failed.join('، ')}`;
    await say(sock, from, { text: decorate(report, '📝', 'تعديل الاستمارات') });
}

const inner = (m) => m?.ephemeralMessage?.message || m?.viewOnceMessage?.message || m?.viewOnceMessageV2?.message || m?.documentWithCaptionMessage?.message || m;

// تُستدعى لكل رسالة؛ ترجع true إذا كانت الرسالة تابعة لجلسة التعديل
export function handleFormsInput({ sock, msg, from, sender, type }) {
    const key = keyOf(sock, from, sender);
    const s = sessions.get(key);
    if (!s) return false;
    if (ownIds.has(msg.key.id) || (msg.key.fromMe && type === 'append')) return false;
    const m = inner(msg.message);
    const part = m?.extendedTextMessage || m?.imageMessage || m?.videoMessage || m?.documentMessage;
    const text = m?.conversation || m?.extendedTextMessage?.text || part?.caption || '';
    const word = text.trim();
    if (!word) return false;
    const fail = (e) => console.error('خطأ تعديل الاستمارات:', e?.message || e);
    const reply = (t) => say(sock, from, { text: decorate(t, '📝', 'تعديل الاستمارات') }).catch(fail);

    if (/^\.?(الغاء|إلغاء)$/.test(word)) { end(key); reply('🚪 تم إلغاء تعديل الاستمارات.'); return true; }
    if (s.step === 'collect' && /^\.?تم$/.test(word)) {
        if (!s.forms.length) { reply('📌 لم تصلني أي استمارة بعد.'); return true; }
        s.step = 'name';
        s.oldNames = detectNames(s.forms);
        touch(key, s);
        reply(summary(s));
        return true;
    }
    if (word.startsWith('.')) return false;   // الأوامر الأخرى تعمل كالمعتاد
    touch(key, s);

    if (s.step === 'collect') {
        if (s.forms.length >= MAX_FORMS) { reply(`📌 وصلت للحد الأقصى (${MAX_FORMS}). اكتب *تم*.`); return true; }
        (s.mentions ||= [])[s.forms.length] = part?.contextInfo?.mentionedJid;
        s.forms.push(text);
        if (s.forms.length === MAX_FORMS) reply(`📥 استلمت ${MAX_FORMS} استمارة، اكتب *تم*.`);
        return true;
    }
    if (s.step === 'name') {
        const fixes = [...word.matchAll(/^(القديم|ايموجي|إيموجي)\s*[:：]\s*(.+)$/gm)];
        if (fixes.length) {
            const names = fixes.filter((f) => f[1] === 'القديم').map((f) => f[2].trim());
            const emoji = fixes.find((f) => f[1] !== 'القديم');
            if (names.length) s.oldNames = names;
            if (emoji) s.oldEmoji = emojiKey(graphemes(emoji[2]).find(isEmoji) || '') || undefined;
            reply(summary(s));
            return true;
        }
        if (!s.oldNames.length) { reply('📌 أرسل أولاً الاسم الحالي هكذا:\nالقديم: اسم النقابة'); return true; }
        s.newName = word;
        s.step = 'emoji';
        reply('الآن أرسل *إيموجي النقابة الجديد*.');
        return true;
    }
    const emoji = graphemes(word).find(isEmoji);
    if (!emoji) { reply('📌 أرسل إيموجي فقط.'); return true; }
    end(key);
    finish(sock, from, s, emoji).catch(fail);
    return true;
}
