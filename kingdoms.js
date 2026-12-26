// قسم الممالك: النقابات
import fs from 'fs';
import path from 'path';
import { generateWAMessageFromContent } from '@whiskeysockets/baileys';
import { sendSectionWithButtons } from './menu.js';

export const kingdomCommandNames = ['الممالك', 'انشاء_نقابة', 'دعوة_للنقابة', 'عرض_الدعوات', 'طرد_من_النقابة', 'قبول_النقابة', 'رفض_النقابة'];

const COST = { create: 3500, invite: 1000, accept: 2000, view: 500, kick: 2000 };
const MAX_MEMBERS = 3;
const FILE = path.join('database', 'guilds.json');

const SECTION_TEXT =
`🏰 𝑲𝑰𝑵𝑮𝑫𝑶𝑴𝑺  ┊  ⋆｡˚ ❀ قِـسْـمُ الـمَـمَـالِـك ❀ ˚｡⋆

┈┈┈┈┈┈┈┈┈

❖ 𝟎𝟏 ┊ النقابات
◦ 🏰 .انشاء_نقابة (${COST.create} نقطة)
◦ 📨 .دعوة_للنقابة @منشن (${COST.invite} نقطة)
◦ 📬 .عرض_الدعوات (${COST.view} نقطة)
◦ 🚪 .طرد_من_النقابة @منشن (${COST.kick} نقطة)

ملاحظات:
• النقابة 3 أعضاء: القائد وعضوان.
• قبول الدعوة يكلف ${COST.accept} نقطة.
• الدعوة والطرد للقائد فقط.

┈┈┈┈┈┈┈┈┈
𝑲𝑰𝑵𝑮𝑫𝑶𝑴𝑺`;

let data = {};
try { data = JSON.parse(fs.readFileSync(FILE, 'utf8')); } catch (e) {
    if (e.code !== 'ENOENT') console.error('تعذر قراءة بيانات النقابات:', e.message);
}
const save = () => {
    fs.mkdirSync(path.dirname(FILE), { recursive: true });
    fs.writeFileSync(FILE, JSON.stringify(data, null, 2));
};

const num = (j) => String(j || '').split('@')[0].split(':')[0];
const same = (a, b) => num(a) === num(b);
const tag = (j) => `@${num(j)}`;
const guildOf = (g, jid) => g.guilds.find((x) => x.members.some((m) => same(m, jid)));

async function sendInvite(sock, from, invite, quoted) {
    const text = `📨 *دعوة للنقابة*\n\nيا ${tag(invite.to)}، ${tag(invite.by)} يدعوك للانضمام إلى نقابته.\n\n> رقم الدعوة: ${invite.id}\n> تكلفة القبول: ${COST.accept} نقطة`;
    const mentions = [invite.to, invite.by];
    const button = (label, id) => ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: label, id }) });
    try {
        const content = { viewOnceMessage: { message: {
            messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
            interactiveMessage: {
                header: { hasMediaAttachment: false },
                body: { text },
                contextInfo: { mentionedJid: mentions },
                nativeFlowMessage: { buttons: [button('✅ قبول', `.قبول_النقابة ${invite.id}`), button('❌ رفض', `.رفض_النقابة ${invite.id}`)] }
            }
        } } };
        const message = generateWAMessageFromContent(from, content, { userJid: sock.user.id });
        await sock.relayMessage(from, message.message, { messageId: message.key.id, additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }] });
    } catch (e) {
        console.error('تعذر إرسال أزرار الدعوة:', e?.message || e);
        await sock.sendMessage(from, { text: `${text}\n\nللقبول: .قبول_النقابة ${invite.id}\nللرفض: .رفض_النقابة ${invite.id}`, mentions }, { quoted });
    }
}

// تنفيذ أوامر المجموعة الواحدة بالترتيب حتى لا تُخصم النقاط مرتين
const queues = new Map();

export async function handleKingdomCommand(ctx) {
    if (!kingdomCommandNames.includes(ctx.cmdBase)) return false;
    const previous = queues.get(ctx.from) || Promise.resolve();
    const task = previous.then(() => run(ctx)).catch((e) => console.error('خطأ قسم الممالك:', e?.message || e));
    queues.set(ctx.from, task);
    await task;
    return true;
}

async function run({ sock, msg, from, sender, cmd, cmdBase, bank, getTarget, getUserProfilePic }) {
    const reply = (text, mentions = []) => sock.sendMessage(from, { text, mentions }, { quoted: msg });
    if (cmdBase === 'الممالك') {
        let pp;
        try { pp = await getUserProfilePic(sock, sender); } catch (e) {}
        if (!(await sendSectionWithButtons(sock, from, SECTION_TEXT, pp, sender))) await reply(SECTION_TEXT);
        return;
    }
    if (!from.endsWith('@g.us')) return reply('⚠️ هذا الأمر يعمل داخل المجموعات فقط.');

    const g = (data[from] ||= { guilds: [], invites: [], nextId: 1 });
    const arg = cmd.split(/\s+/)[1];
    const afford = async (cost) => {
        const points = (await bank.get(sender)) || 0;
        if (points >= cost) return true;
        await reply(`❌ تحتاج إلى ${cost} نقطة، ورصيدك ${points}.`);
        return false;
    };

    if (cmdBase === 'انشاء_نقابة') {
        if (guildOf(g, sender)) return reply('⚠️ أنت في نقابة مسبقاً.');
        if (!(await afford(COST.create))) return;
        await bank.add(sender, -COST.create);
        g.guilds.push({ leader: sender, members: [sender] });
        g.invites = g.invites.filter((i) => !same(i.to, sender));
        save();
        return reply(`🏰 تم إنشاء نقابتك يا ${tag(sender)}، وأنت قائدها.\nادعُ عضوين بـ \`.دعوة_للنقابة @منشن\``, [sender]);
    }

    if (cmdBase === 'دعوة_للنقابة' || cmdBase === 'طرد_من_النقابة') {
        const guild = guildOf(g, sender);
        if (!guild || !same(guild.leader, sender)) return reply('❌ هذا الأمر لقائد النقابة فقط.');
        const target = getTarget(msg);
        if (!target || same(target, sender)) return reply(`⚠️ اعمل منشن للشخص أو رد على رسالته: \`.${cmdBase} @منشن\``);

        if (cmdBase === 'طرد_من_النقابة') {
            if (!guild.members.some((m) => same(m, target))) return reply('⚠️ هذا الشخص ليس في نقابتك.');
            if (!(await afford(COST.kick))) return;
            await bank.add(sender, -COST.kick);
            guild.members = guild.members.filter((m) => !same(m, target));
            save();
            return reply(`🚪 تم طرد ${tag(target)} من النقابة.`, [target]);
        }

        if (same(target, sock.user?.id) || same(target, sock.user?.lid)) return reply('⚠️ لا يمكن دعوة البوت.');
        if (guild.members.length >= MAX_MEMBERS) return reply('⚠️ نقابتك مكتملة (3 أعضاء).');
        if (guildOf(g, target)) return reply('⚠️ هذا الشخص في نقابة مسبقاً.');
        if (g.invites.some((i) => same(i.to, target) && same(i.by, sender))) return reply('⚠️ دعوتك له ما زالت معلقة.');
        if (!(await afford(COST.invite))) return;
        await bank.add(sender, -COST.invite);
        const invite = { id: g.nextId++, by: sender, to: target };
        g.invites.push(invite);
        save();
        return sendInvite(sock, from, invite, msg);
    }

    if (cmdBase === 'عرض_الدعوات') {
        const mine = g.invites.filter((i) => same(i.to, sender));
        if (!mine.length) return reply('📭 لا توجد دعوات لك.');
        if (!arg && mine.length > 1) {
            const list = mine.map((i, n) => `> ${n + 1}. من ${tag(i.by)}`).join('\n');
            return reply(`📬 *دعواتك:*\n\n${list}\n\nلعرض دعوة اكتب: \`.عرض_الدعوات 1\``, mine.map((i) => i.by));
        }
        const number = Number(String(arg || '1').replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
        const invite = mine[number - 1];
        if (!invite) return reply('⚠️ رقم الدعوة غير صحيح.');
        if (!(await afford(COST.view))) return;
        await bank.add(sender, -COST.view);
        return sendInvite(sock, from, invite, msg);
    }

    // قبول_النقابة / رفض_النقابة
    const invite = g.invites.find((i) => i.id === Number(arg));
    if (!invite) return reply('⚠️ هذه الدعوة لم تعد متاحة.');
    if (!same(invite.to, sender)) return reply('❌ هذه الدعوة ليست لك.');
    const mentions = [invite.by, sender];

    if (cmdBase === 'رفض_النقابة') {
        g.invites = g.invites.filter((i) => i !== invite);
        save();
        return reply(`❌ يا ${tag(invite.by)}، ${tag(sender)} رفض دعوتك للنقابة.`, mentions);
    }

    const guild = g.guilds.find((x) => same(x.leader, invite.by));
    if (!guild || guild.members.length >= MAX_MEMBERS) return reply('⚠️ النقابة مكتملة أو لم تعد موجودة.');
    if (guildOf(g, sender)) return reply('⚠️ أنت في نقابة مسبقاً.');
    if (!(await afford(COST.accept))) return;
    await bank.add(sender, -COST.accept);
    guild.members.push(sender);
    g.invites = g.invites.filter((i) => !same(i.to, sender));
    save();
    return reply(`✅ يا ${tag(invite.by)}، ${tag(sender)} قبل دعوتك وانضم إلى النقابة.`, mentions);
}
