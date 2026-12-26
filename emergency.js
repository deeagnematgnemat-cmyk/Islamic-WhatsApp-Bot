// قسم الطوارئ: درع، موثوق، نسخة_المجموعة، استرجاع
import fs from 'fs';
import path from 'path';
import { sendSectionWithButtons } from './menu.js';

const FILE = path.join('database', 'emergency.json');
const LIMIT = 3;           // عدد الأعضاء المطرودين
const WINDOW = 60 * 1000;  // خلال دقيقة

export const emergencyCommandNames = ['درع', 'موثوق', 'نسخة_المجموعة', 'استرجاع', 'طوارئ', 'انهاء_الطوارئ', 'تغيير_الرابط', 'سجل_الطوارئ', 'حالة_الدرع', 'قسم_الطوارئ'];

const SECTION_TEXT =
`🚨 𝑬𝑴𝑬𝑹𝑮𝑬𝑵𝑪𝒀  ┊  ⋆｡˚ ❀ قِـسْـمُ الـطَّـوَارِئ ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ الدرع
◦ 🛡️ .درع تفعيل / ايقاف
◦ 📊 .حالة_الدرع
◦ 🤝 .موثوق @منشن
◦ ➖ .موثوق حذف @منشن

❖ 𝟎𝟐 ┊ الطوارئ
◦ 🚨 .طوارئ
◦ ✅ .انهاء_الطوارئ
◦ 🔗 .تغيير_الرابط
◦ 📜 .سجل_الطوارئ

❖ 𝟎𝟑 ┊ النسخ
◦ 💾 .نسخة_المجموعة
◦ ♻️ .استرجاع

ملاحظة: الأوامر لمنشئ المجموعة والمطور فقط.

┈┈┈┈┈┈┈┈┈
𝑬𝑴𝑬𝑹𝑮𝑬𝑵𝑪𝒀`;

let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') console.error('تعذر قراءة بيانات الطوارئ:', e.message);
}
const save = () => {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
};
const groupData = (id) => (data[id] ||= { shield: false, trusted: [], backup: null });

const num = (j) => String(j || '').split('@')[0].split(':')[0].replace(/[^0-9]/g, '');
const idsOf = (p) => (typeof p === 'string' ? [p] : [p?.id, p?.phoneNumber, p?.lid, p?.jid]).filter(Boolean);
const findMember = (meta, who) => {
    const wanted = idsOf(who).map(num);
    return meta.participants.find((p) => idsOf(p).some((j) => wanted.includes(num(j))));
};
const isOwnerOf = (meta, p) => !!p && (p.admin === 'superadmin' || idsOf(p).some((j) => num(j) === num(meta.owner)));

export async function handleEmergencyCommand({ sock, msg, from, sender, cmd, cmdBase, isDev, reply }) {
    if (!emergencyCommandNames.includes(cmdBase)) return false;
    if (cmdBase === 'قسم_الطوارئ') {
        const pp = await sock.profilePictureUrl(sender, 'image').catch(() => null);
        if (!(await sendSectionWithButtons(sock, from, SECTION_TEXT, pp, sender))) await reply(SECTION_TEXT);
        return true;
    }
    if (!from.endsWith('@g.us')) { await reply('⚠️ هذا الأمر يعمل داخل المجموعات فقط.'); return true; }
    try {
        const meta = await sock.groupMetadata(from);
        if (!msg.key.fromMe && !isDev && !isOwnerOf(meta, findMember(meta, sender))) {
            await reply('❌ هذا الأمر لمنشئ المجموعة والمطور فقط.');
            return true;
        }
        const g = groupData(from);
        const args = cmd.split(/\s+/).slice(1).join(' ');

        if (cmdBase === 'درع') {
            if (args === 'تفعيل') { g.shield = true; save(); await reply('🛡️ تم تفعيل الدرع. تأكد أن البوت مشرف.'); }
            else if (args === 'ايقاف') { g.shield = false; save(); await reply('✅ تم إيقاف الدرع.'); }
            else await reply(`🛡️ الدرع: ${g.shield ? 'مفعل' : 'متوقف'}\n\nالاستخدام: \`.درع تفعيل\` أو \`.درع ايقاف\``);
            return true;
        }

        if (cmdBase === 'موثوق') {
            const ctx = msg.message?.extendedTextMessage?.contextInfo || {};
            const target = ctx.mentionedJid?.[0] || ctx.participant;
            const isRemove = /^حذف(\s|$)/.test(args);
            if (!target) {
                if (args) { await reply('⚠️ رد على رسالة الشخص أو اعمل له منشن.'); return true; }
                const list = g.trusted.map((t, i) => `> ${i + 1}. @${num(t[0])}`).join('\n') || '> لا يوجد موثوقون';
                await reply(`🤝 *الموثوقون:*\n\n${list}\n\nللإضافة: \`.موثوق @منشن\`\nللحذف: \`.موثوق حذف @منشن\``, g.trusted.map((t) => t[0]));
                return true;
            }
            const ids = [...new Set([target, ...idsOf(findMember(meta, target) || target)])];
            const nums = ids.map(num);
            const index = g.trusted.findIndex((t) => t.some((j) => nums.includes(num(j))));
            if (isRemove) {
                if (index < 0) { await reply('⚠️ هذا الشخص ليس من الموثوقين.'); return true; }
                g.trusted.splice(index, 1); save();
                await reply(`➖ تمت إزالة @${num(target)} من الموثوقين.`, [target]);
            } else {
                if (index >= 0) { await reply('⚠️ هذا الشخص موثوق مسبقاً.'); return true; }
                g.trusted.push(ids); save();
                await reply(`✅ تمت إضافة @${num(target)} إلى الموثوقين.`, [target]);
            }
            return true;
        }

        if (cmdBase === 'نسخة_المجموعة') {
            const members = meta.participants.map((p) => ({ id: p.id, phone: p.phoneNumber ? num(p.phoneNumber) : (p.id.endsWith('@s.whatsapp.net') ? num(p.id) : null), admin: p.admin || null }));
            g.backup = { date: new Date().toISOString(), name: meta.subject, desc: meta.desc || '', members };
            save();
            try {
                await sock.sendMessage(sender, { document: Buffer.from(JSON.stringify(g.backup, null, 2)), mimetype: 'application/json', fileName: 'group-backup.json', caption: `💾 نسخة مجموعة: ${meta.subject}` });
                await reply('✅ تم حفظ النسخة وأرسلتها لك على الخاص.');
            } catch (e) { await reply('⚠️ تم حفظ النسخة، لكن تعذر إرسالها على الخاص.'); }
            return true;
        }

        if (cmdBase === 'طوارئ') {
            await sock.groupSettingUpdate(from, 'announcement');
            await sock.groupRevokeInvite(from);
            await reply('🚨 وضع الطوارئ: تم قفل المجموعة وتغيير رابط الدعوة.\nللفتح: `.انهاء_الطوارئ`');
            return true;
        }

        if (cmdBase === 'انهاء_الطوارئ') {
            await sock.groupSettingUpdate(from, 'not_announcement');
            await reply('✅ انتهت الطوارئ وتم فتح المجموعة.');
            return true;
        }

        if (cmdBase === 'تغيير_الرابط') {
            await sock.groupRevokeInvite(from);
            await reply('🔗 تم إلغاء رابط الدعوة القديم وإنشاء رابط جديد.');
            return true;
        }

        if (cmdBase === 'سجل_الطوارئ') {
            const entries = g.log || [];
            const lines = entries.map((e) => `> ${new Date(e.date).toLocaleString('en-GB', { timeZone: 'Asia/Amman' })}\n> @${num(e.by)} ${e.action === 'remove' ? 'طرد' : 'نزّل من الإشراف'} @${num(e.target)}`).join('\n\n');
            await reply(`📜 *سجل الطوارئ:*\n\n${lines || '> السجل فارغ'}`, entries.flatMap((e) => [e.by, e.target]));
            return true;
        }

        if (cmdBase === 'حالة_الدرع') {
            const me = findMember(meta, { id: sock.user?.id, lid: sock.user?.lid });
            await reply(`🛡️ *حالة الدرع:*\n\n> الدرع: ${g.shield ? 'مفعل' : 'متوقف'}\n> البوت مشرف: ${me?.admin ? 'نعم' : 'لا'}\n> الموثوقون: ${g.trusted.length}\n> آخر نسخة: ${g.backup ? new Date(g.backup.date).toLocaleString('en-GB', { timeZone: 'Asia/Amman' }) : 'لا توجد'}`);
            return true;
        }

        // استرجاع: الاسم والوصف
        if (!g.backup) { await reply('⚠️ لا توجد نسخة محفوظة. استخدم `.نسخة_المجموعة` أولاً.'); return true; }
        if (g.backup.name !== meta.subject) await sock.groupUpdateSubject(from, g.backup.name);
        if (g.backup.desc !== (meta.desc || '')) await sock.groupUpdateDescription(from, g.backup.desc);
        await reply('✅ تم استرجاع اسم المجموعة ووصفها.');
    } catch (e) {
        console.error('خطأ قسم الطوارئ:', e?.message || e);
        await reply('❌ تعذر تنفيذ الأمر. تأكد أن البوت مشرف.').catch(() => {});
    }
    return true;
}

// الدرع: ينزّل المشرف الذي يطرد عدة أعضاء بسرعة
export function setupEmergencyShield(sock) {
    const kicks = new Map();
    sock.ev.on('group-participants.update', async ({ id, action, participants, author, authorPn }) => {
        try {
            if (!['remove', 'demote'].includes(action) || !author) return;
            const authorIds = [author, authorPn].filter(Boolean);
            const authorNums = authorIds.map(num);
            // مغادرة العضو بنفسه لا تُحسب
            const removed = (participants || []).filter((p) => !idsOf(p).some((j) => authorNums.includes(num(j))));
            if (!removed.length) return;
            const g = groupData(id);
            const date = new Date().toISOString();
            g.log = [...(g.log || []), ...removed.map((p) => ({ date, action, by: author, target: idsOf(p)[0] }))].slice(-30);
            save();
            if (action !== 'remove' || !g.shield) return;
            const key = `${id}|${num(author)}`;
            const now = Date.now();
            const times = (kicks.get(key) || []).filter((t) => now - t < WINDOW).concat(removed.map(() => now));
            kicks.set(key, times);
            if (times.length < LIMIT) return;

            const meta = await sock.groupMetadata(id);
            const member = findMember(meta, { id: author, phoneNumber: authorPn });
            if (!member?.admin || isOwnerOf(meta, member)) return;
            const nums = [...authorIds, ...idsOf(member)].map(num);
            if ([sock.user?.id, sock.user?.lid].filter(Boolean).some((j) => nums.includes(num(j)))) return;
            if (data[id].trusted.some((t) => t.some((j) => nums.includes(num(j))))) return;

            kicks.delete(key);
            await sock.groupParticipantsUpdate(id, [member.id], 'demote');
            await sock.sendMessage(id, { text: `🚨 تم تنزيل @${num(member.id)} من الإشراف لطرده عدة أعضاء بسرعة.`, mentions: [member.id] });
        } catch (e) { console.error('خطأ الدرع:', e?.message || e); }
    });
}
