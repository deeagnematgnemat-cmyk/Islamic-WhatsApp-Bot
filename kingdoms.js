// قسم الممالك: النقابات
import fs from 'fs';
import path from 'path';
import { generateWAMessageFromContent } from '@whiskeysockets/baileys';
import { sendSectionWithButtons } from './menu.js';
import { getImages, pixelate } from './anime.js';
import { CHARACTERS } from './animeData.js';
import { normAr } from './extras.js';

export const kingdomCommandNames = ['الممالك', 'انشاء_نقابة', 'دعوة_للنقابة', 'عرض_الدعوات', 'طرد_من_النقابة', 'قبول_النقابة', 'رفض_النقابة', 'تحدي', 'اختار_للتحدي', 'توب_النقابات', 'قبول_التحدي', 'رفض_التحدي', 'عرض_التحديات', 'انهاء_التحدي', 'شرح_النقابات', 'الغاء_التحدي', 'مغادرة_النقابة', 'حل_النقابة', 'نقابتي'];

const COST = { create: 3500, invite: 1000, accept: 2000, view: 500, kick: 2000, leave: 1500, dissolve: 3500 };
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
◦ 🚶 .مغادرة_النقابة (${COST.leave} نقطة)
◦ 💥 .حل_النقابة (${COST.dissolve} نقطة)
◦ 🛡️ .نقابتي

❖ 𝟎𝟐 ┊ التحديات
◦ ⚔️ .تحدي @منشن (1000 نقطة لكل قائد)
◦ 🗡️ .اختار_للتحدي انا / @منشن
◦ 🏆 .توب_النقابات
◦ 📬 .عرض_التحديات
◦ 🏳️ .انهاء_التحدي
◦ ↩️ .الغاء_التحدي

ملاحظات:
• الفوز 3 نقاط، التعادل نقطة، الخسارة ناقص نقطة.
• النقابة 3 أعضاء: القائد وعضوان.
• قبول الدعوة يكلف ${COST.accept} نقطة.
• الدعوة والطرد وحل النقابة للقائد فقط.

┈┈┈┈┈┈┈┈┈
𝑲𝑰𝑵𝑮𝑫𝑶𝑴𝑺`;

// شرح القسم كاملاً
const GUIDE_TEXT =
`📖 *شرح الممالك والنقابات*

*🏰 الفكرة*
كوّن نقابة من 3 أعضاء، وتحدَّ النقابات الأخرى، واجمع نقاط التقييم لتتصدر الترتيب. لكل مجموعة نقاباتها وترتيبها.

*💰 نوعان من النقاط*
• نقاط البنك: تدفع بها الرسوم.
• نقاط التقييم: تخص النقابة وتحدد ترتيبها.

*👥 النقابة*
• \`.انشاء_نقابة\` بـ 3500 نقطة، ومنشئها هو القائد.
• النقابة: القائد وعضوان، ولا ينضم الشخص لأكثر من نقابة.
• \`.دعوة_للنقابة @منشن\` للقائد فقط بـ 1000 نقطة.
• \`.طرد_من_النقابة @منشن\` للقائد فقط بـ 2000 نقطة.
• \`.مغادرة_النقابة\` للعضو بـ 1500 نقطة، ولا يغادر من اختير للنزال حتى ينتهي التحدي.
• \`.حل_النقابة\` للقائد فقط بـ 3500 نقطة، وتُحذف النقابة ونقاط تقييمها. لا تُحل وعليها تحدٍ مقبول، والتحديات المعلقة تُلغى وترجع رسومها للمتحدي.
• \`.نقابتي\` يعرض القائد والأعضاء والنقاط والتحدي القادم مجاناً.
• إذا خرج القائد من المجموعة تنتقل القيادة لأقدم عضو، وإذا لم يبقَ أعضاء تُحل النقابة تلقائياً دون رسوم.

*📨 دعوات الانضمام*
• القبول بـ 2000 نقطة.
• الرفض مجاني، ولا ترجع الـ 1000 لصاحب الدعوة.
• يصل صاحب الدعوة رد بالقبول أو الرفض.
• \`.عرض_الدعوات\`: إذا عندك دعوة واحدة تظهر وتُخصم 500 نقطة. وإذا أكثر تظهر القائمة مجاناً، ثم \`.عرض_الدعوات 1\` بـ 500 نقطة.

*⚔️ إرسال التحدي*
• \`.تحدي @قائد\` بين نقابتين مكتملتين، ولا يقبل منشن من ليس قائد نقابة.
• بعده اكتب الموعد خلال 10 دقائق، بتوقيت الأردن، بصيغة يوم/شهر ثم الساعة ثم صباح أو مساء.
  مثال: \`5/1 9:30 مساء\`
• يدفع كل قائد 1000 نقطة: المتحدي عند كتابة الموعد، والخصم عند القبول.
• إذا رُفض التحدي، أو جاء الموعد دون رد، ترجع الـ 1000 للمتحدي.
• \`.عرض_التحديات\` يعرض التحديات الواصلة لك، و\`.عرض_التحديات 1\` يعرض رسالتها مع زري القبول والرفض. العرض مجاني.
• يمكن أن تصلك عدة تحديات، لكنك تقبل واحداً فقط حتى ينتهي.
• لا ترسل تحدياً جديداً ولك تحدٍ معلق أو لم ينتهِ.

*⏰ وقت التحدي*
• ينبه البوت القائدين، وأمامهما 10 دقائق.
• كل قائد يكتب \`.اختار_للتحدي انا\` أو \`.اختار_للتحدي @عضو\`، ويجب أن تكون النقابة مكتملة.
• إذا حضر طرف واحد يفوز، ويخسر الغائب.
• إذا غاب الطرفان يُلغى التحدي وترجع الرسوم.

*🎮 النزال (1 ضد 1)*
• 15 فعالية: معرفة الصورة، كتابة، تفكيك، عين، خمن الشخصية.
• 30 ثانية لكل فعالية، وتُحسب لأول جواب صحيح من المتنافسَين فقط.
• إذا لم يجب أحد لا تُحسب نقطة.
• في التفكيك اكتب الحروف وبينها مسافات، مثل: ل و ف ي
• عند التعادل بعد 15 تستمر الفعاليات حتى يتقدم أحدكما، وإذا بقي التعادل حتى الفعالية 30 ينتهي تعادلاً.
• إذا كانت مباراة أخرى جارية في المجموعة تنتظر مباراتكم حتى تنتهي.

*🏆 التقييم*
• الفوز: +3
• التعادل: +1 لكل نقابة
• الخسارة: -1
• رسوم التحدي الملعوب لا ترجع.
• الموسم أسبوع: تُصفّر نقاط التقييم لكل النقابات كل سبت الساعة 12:00 ليلاً بتوقيت الأردن.

*↩️ إلغاء التحدي*
\`.الغاء_التحدي\` للقائد المتحدي قبل أن يقبله الخصم: يُلغى دون خسارة نقاط، وترجع الـ 1000.

*🏳️ الانسحاب*
\`.انهاء_التحدي\` للقائد بعد قبول التحدي: تخسر نقطة، ويأخذ الخصم 3، ولا ترجع الرسوم.

*📊 الترتيب*
\`.توب_النقابات\` يعرض أعلى 10 نقابات.`;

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

async function sendChoice(sock, from, text, mentions, acceptId, rejectId, quoted) {
    const button = (label, id) => ({ name: 'quick_reply', buttonParamsJson: JSON.stringify({ display_text: label, id }) });
    try {
        const content = { viewOnceMessage: { message: {
            messageContextInfo: { deviceListMetadata: {}, deviceListMetadataVersion: 2 },
            interactiveMessage: {
                header: { hasMediaAttachment: false },
                body: { text },
                contextInfo: { mentionedJid: mentions },
                nativeFlowMessage: { buttons: [button('✅ قبول', acceptId), button('❌ رفض', rejectId)] }
            }
        } } };
        const message = generateWAMessageFromContent(from, content, { userJid: sock.user.id });
        await sock.relayMessage(from, message.message, { messageId: message.key.id, additionalNodes: [{ tag: 'biz', attrs: {}, content: [{ tag: 'interactive', attrs: { type: 'native_flow', v: '1' }, content: [{ tag: 'native_flow', attrs: { v: '9', name: 'mixed' } }] }] }] });
    } catch (e) {
        console.error('تعذر إرسال الأزرار:', e?.message || e);
        await sock.sendMessage(from, { text: `${text}\n\nللقبول: ${acceptId}\nللرفض: ${rejectId}`, mentions }, { quoted });
    }
}

const sendInvite = (sock, from, invite, quoted) => sendChoice(sock, from,
    `📨 *دعوة للنقابة*\n\nيا ${tag(invite.to)}، ${tag(invite.by)} يدعوك للانضمام إلى نقابته.\n\n> رقم الدعوة: ${invite.id}\n> تكلفة القبول: ${COST.accept} نقطة`,
    [invite.to, invite.by], `.قبول_النقابة ${invite.id}`, `.رفض_النقابة ${invite.id}`, quoted);

// تنفيذ أوامر المجموعة الواحدة بالترتيب حتى لا تُخصم النقاط مرتين
const queues = new Map();

function enqueue(from, job) {
    const task = (queues.get(from) || Promise.resolve()).then(job).catch((e) => { console.error('خطأ قسم الممالك:', e?.message || e); });
    queues.set(from, task);
    return task;
}

export async function handleKingdomCommand(ctx) {
    if (!kingdomCommandNames.includes(ctx.cmdBase)) return false;
    await enqueue(ctx.from, () => run(ctx));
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
    if (cmdBase === 'شرح_النقابات') return reply(GUIDE_TEXT);
    if (!from.endsWith('@g.us')) return reply('⚠️ هذا الأمر يعمل داخل المجموعات فقط.');

    const g = (data[from] ||= { guilds: [], invites: [], nextId: 1 });
    resetSeason(g);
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

    if (cmdBase === 'نقابتي') {
        const guild = guildOf(g, sender);
        if (!guild) return reply('❌ لست في نقابة.');
        const others = guild.members.filter((m) => !same(m, guild.leader));
        const next = (g.challenges || []).filter((c) => ACTIVE.includes(c.status) && (same(c.a, guild.leader) || same(c.b, guild.leader)))[0];
        const rival = next && (same(next.a, guild.leader) ? next.b : next.a);
        return reply(`🛡️ *نقابتك*\n\n👑 القائد: ${tag(guild.leader)}\n👥 الأعضاء: ${others.map(tag).join('، ') || 'لا يوجد'}\n🏆 النقاط: ${guild.rating || 0}\n⚔️ التحدي القادم: ${next ? `ضد ${tag(rival)} ┊ ${when(next.time)} (الأردن)` : 'لا يوجد'}`,
            [guild.leader, ...others, ...(rival ? [rival] : [])]);
    }

    if (cmdBase === 'مغادرة_النقابة') {
        const guild = guildOf(g, sender);
        if (!guild) return reply('❌ لست في نقابة.');
        if (same(guild.leader, sender)) return reply('⚠️ أنت القائد، استخدم `.حل_النقابة`');
        const ch = challengeOf(g, guild.leader);
        if (ch && (same(ch.fa, sender) || same(ch.fb, sender))) return reply('⚠️ أنت المختار للنزال، لا يمكنك المغادرة حتى ينتهي التحدي.');
        if (!(await afford(COST.leave))) return;
        await bank.add(sender, -COST.leave);
        guild.members = guild.members.filter((m) => !same(m, sender));
        save();
        return reply(`🚶 غادر ${tag(sender)} النقابة (-${COST.leave} نقطة).`, [sender, guild.leader]);
    }

    if (cmdBase === 'حل_النقابة') {
        const guild = guildOf(g, sender);
        if (!guild || !same(guild.leader, sender)) return reply('❌ هذا الأمر لقائد النقابة فقط.');
        if (challengeOf(g, guild.leader)) return reply('⚠️ لديكم تحدٍ مقبول لم ينتهِ، أنهِه أولاً.');
        if (!(await afford(COST.dissolve))) return;
        await bank.add(sender, -COST.dissolve);
        await removeGuild(g, guild, bank);
        return reply(`💥 تم حل نقابة ${tag(sender)} (-${COST.dissolve} نقطة).`, guild.members);
    }

    if (await runChallenge({ sock, msg, from, sender, cmd, cmdBase, bank, getTarget, g, reply, afford, arg })) return;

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

// ================================================================ التحديات
const FEE = 1000;
const WAIT = 10 * 60 * 1000;
const ANSWER_TIME = 30 * 1000;
const ROUNDS = 15;
const MAX_ROUNDS = 30;   // إذا استمر التعادل حتى هنا ينتهي التحدي تعادلاً
const matches = new Map();   // المجموعة -> المباراة الجارية
let words = ['ناروتو', 'ساسكي', 'لوفي', 'زورو', 'ايتاتشي'];

const botOf = (sock) => num(sock.user?.id);
const guildByLeader = (g, jid) => g.guilds.find((x) => same(x.leader, jid));
const ACTIVE = ['accepted', 'waiting', 'playing'];   // تحدٍ مقبول لم ينتهِ بعد
const challengeOf = (g, leader) => (g.challenges || []).find((c) => ACTIVE.includes(c.status) && (same(c.a, leader) || same(c.b, leader)));
const sendChallenge = (sock, from, ch, quoted) => sendChoice(sock, from,
    `⚔️ *تحدي نقابات*\n\nيا ${tag(ch.b)}، ${tag(ch.a)} يتحداك.\n🗓️ الموعد: ${when(ch.time)} (الأردن)\n> تكلفة القبول: ${FEE} نقطة`,
    [ch.b, ch.a], `.قبول_التحدي ${ch.id}`, `.رفض_التحدي ${ch.id}`, quoted);
const drop = (g, ch) => { g.challenges = g.challenges.filter((c) => c !== ch); save(); };
const when = (t) => new Date(t).toLocaleString('ar-JO', { timeZone: 'Asia/Amman', day: 'numeric', month: 'numeric', hour: 'numeric', minute: '2-digit' });

// «5/1 9:30 مساء» بتوقيت الأردن
function parseDate(text, now = Date.now()) {
    const t = text.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).trim();
    const m = t.match(/^(\d{1,2})\s*[\/-]\s*(\d{1,2})\s+(\d{1,2})(?::(\d{2}))?\s*(صباحا?ً?|مساءا?ً?|ص|م)$/);
    if (!m) return null;
    const [, day, month, hour, minute = '0', half] = m;
    if (+hour < 1 || +hour > 12 || +minute > 59 || +month < 1 || +month > 12) return null;
    const h = (+hour % 12) + (half.startsWith('م') ? 12 : 0);
    let year = new Date(now + 3 * 3600000).getUTCFullYear();
    const build = () => Date.UTC(year, month - 1, +day, h - 3, +minute);
    if (build() <= now) year++;
    const result = build();
    return new Date(result + 3 * 3600000).getUTCDate() === +day ? result : null;
}

// الموسم أسبوع يبدأ السبت 00:00 بتوقيت الأردن، وعند بدايته تُصفّر نقاط التقييم
function resetSeason(g, now = Date.now()) {
    const season = Math.floor((now + 3 * 3600000 - 2 * 86400000) / (7 * 86400000));
    if (g.season === season) return;
    if (g.season !== undefined) for (const guild of g.guilds) guild.rating = 0;
    g.season = season;
    save();
}

function rate(g, winner, loser, draw = false) {
    resetSeason(g);
    for (const [leader, points] of [[winner, draw ? 1 : 3], [loser, draw ? 1 : -1]]) {
        const guild = guildByLeader(g, leader);
        if (guild) guild.rating = (guild.rating || 0) + points;
    }
}

async function runChallenge({ sock, msg, from, sender, cmd, cmdBase, bank, getTarget, g, reply, afford, arg }) {
    g.challenges ||= [];
    if (cmdBase === 'توب_النقابات') {
        const top = [...g.guilds].sort((x, y) => (y.rating || 0) - (x.rating || 0)).slice(0, 10);
        const list = top.map((x, i) => `> ${i + 1}. نقابة ${tag(x.leader)}: ${x.rating || 0} نقطة`).join('\n');
        await reply(`🏆 *توب النقابات:*\n\n${list || '> لا توجد نقابات'}`, top.map((x) => x.leader));
        return true;
    }

    if (cmdBase === 'تحدي') {
        const mine = guildByLeader(g, sender);
        const target = getTarget(msg);
        if (!mine) await reply('❌ هذا الأمر لقائد النقابة فقط.');
        else if (mine.members.length < MAX_MEMBERS) await reply('⚠️ يجب أن تكتمل نقابتك (3 أعضاء).');
        else if (!target || same(target, sender)) await reply('⚠️ منشن قائد النقابة: `.تحدي @منشن`');
        else if (!guildOf(g, target)) await reply('❌ مرفوض: هذا الشخص ليس لديه نقابة.');
        else if (!guildByLeader(g, target)) await reply('❌ مرفوض: هذا الشخص ليس قائد نقابة.');
        else if (guildByLeader(g, target).members.length < MAX_MEMBERS) await reply('⚠️ نقابة الخصم غير مكتملة.');
        else if (challengeOf(g, sender)) await reply('⚠️ لديك تحدٍ لم ينتهِ بعد.');
        else if (g.challenges.some((c) => same(c.a, sender))) await reply('⚠️ أرسلت تحدياً ما زال معلقاً.');
        else if (await afford(FEE)) {
            g.challenges.push({ id: g.nextId++, a: sender, b: target, status: 'date', created: Date.now(), bot: botOf(sock) });
            save();
            await reply('🗓️ اكتب موعد التحدي (يوم/شهر الساعة صباح أو مساء) بتوقيت الأردن.\nمثال: `5/1 9:30 مساء`');
        }
        return true;
    }

    if (cmdBase === 'عرض_التحديات') {
        const mine = g.challenges.filter((c) => c.status === 'pending' && same(c.b, sender));
        if (!guildByLeader(g, sender)) await reply('❌ هذا الأمر لقائد النقابة فقط.');
        else if (!mine.length) await reply('📭 لا توجد تحديات لك.');
        else if (!arg) await reply(`📬 *التحديات:*\n\n${mine.map((c, i) => `> ${i + 1}. من ${tag(c.a)} ┊ ${when(c.time)}`).join('\n')}\n\nلعرض تحدٍ اكتب: \`.عرض_التحديات 1\``, mine.map((c) => c.a));
        else {
            const ch = mine[Number(arg.replace(/[٠-٩]/g, (d) => '٠١٢٣٤٥٦٧٨٩'.indexOf(d))) - 1];
            if (!ch) await reply('⚠️ رقم التحدي غير صحيح.');
            else await sendChallenge(sock, from, ch, msg);
        }
        return true;
    }

    if (cmdBase === 'الغاء_التحدي') {
        if (!guildByLeader(g, sender)) { await reply('❌ هذا الأمر لقائد النقابة فقط.'); return true; }
        const ch = g.challenges.find((c) => ['date', 'pending'].includes(c.status) && same(c.a, sender));
        if (!ch) { await reply(challengeOf(g, sender) ? '⚠️ التحدي مقبول، للانسحاب استخدم `.انهاء_التحدي`' : '❌ لا يوجد تحدٍ معلق أرسلته.'); return true; }
        const paid = ch.status === 'pending';
        drop(g, ch);
        if (paid) await bank.add(sender, FEE);
        await reply(`↩️ ألغى ${tag(sender)} تحديه لـ ${tag(ch.b)}${paid ? `، ورجعت له ${FEE} نقطة` : ''}.`, [sender, ch.b]);
        return true;
    }

    if (cmdBase === 'انهاء_التحدي') {
        const ch = challengeOf(g, sender);
        if (!guildByLeader(g, sender) || !ch) { await reply('❌ لا يوجد تحدٍ مقبول لك كقائد.'); return true; }
        const winner = same(ch.a, sender) ? ch.b : ch.a;
        const match = matches.get(from);
        if (match?.ch === ch) { clearTimeout(match.question?.timer); matches.delete(from); }
        rate(g, winner, sender);
        drop(g, ch);
        await reply(`🏳️ انسحب ${tag(sender)} من التحدي (-1)\n🏆 وفازت نقابة ${tag(winner)} (+3)`, [sender, winner]);
        return true;
    }

    if (cmdBase === 'قبول_التحدي' || cmdBase === 'رفض_التحدي') {
        const ch = g.challenges.find((c) => c.id === Number(arg) && c.status === 'pending');
        if (!ch) { await reply('⚠️ هذا التحدي لم يعد متاحاً.'); return true; }
        if (!same(ch.b, sender)) { await reply('❌ هذا التحدي ليس لك.'); return true; }
        if (cmdBase === 'رفض_التحدي') {
            drop(g, ch);
            await bank.add(ch.a, FEE);
            await reply(`❌ يا ${tag(ch.a)}، ${tag(sender)} رفض التحدي، ورجعت لك ${FEE} نقطة.`, [ch.a, sender]);
            return true;
        }
        if (guildByLeader(g, ch.a)?.members.length !== MAX_MEMBERS || guildByLeader(g, ch.b)?.members.length !== MAX_MEMBERS) { await reply('⚠️ يجب أن تكون النقابتان مكتملتين.'); return true; }
        if (challengeOf(g, sender)) { await reply('⚠️ لا يمكنك قبول تحدٍ آخر حتى ينتهي تحديك الحالي.'); return true; }
        if (challengeOf(g, ch.a)) { await reply('⚠️ صاحب التحدي لديه تحدٍ لم ينتهِ بعد.'); return true; }
        if (!(await afford(FEE))) return true;
        await bank.add(sender, -FEE);
        ch.status = 'accepted'; save();
        await reply(`⚔️ يا ${tag(ch.a)}، ${tag(sender)} قبل التحدي.\n🗓️ الموعد: ${when(ch.time)}`, [ch.a, sender]);
        return true;
    }

    if (cmdBase === 'اختار_للتحدي') {
        const ch = challengeOf(g, sender);
        const guild = guildByLeader(g, sender);
        if (!guild || !ch) { await reply('❌ لا يوجد تحدٍ لك كقائد.'); return true; }
        if (ch.status !== 'waiting') { await reply('⚠️ الاختيار يكون عند حلول موعد التحدي.'); return true; }
        if (guild.members.length < MAX_MEMBERS) { await reply('⚠️ نقابتك غير مكتملة.'); return true; }
        const fighter = arg === 'انا' ? sender : getTarget(msg);
        if (!fighter || !guild.members.some((m) => same(m, fighter))) { await reply('⚠️ اكتب `.اختار_للتحدي انا` أو منشن أحد عضوي نقابتك.'); return true; }
        ch[same(ch.a, sender) ? 'fa' : 'fb'] = fighter;
        save();
        await reply(`🗡️ تم اختيار ${tag(fighter)}.`, [fighter]);
        if (ch.fa && ch.fb) startMatch(sock, from, ch);
        return true;
    }
    return false;
}

function startMatch(sock, from, ch) {
    ch.status = 'playing'; save();
    if (matches.has(from)) return;   // تبدأ بعد انتهاء المباراة الجارية
    const types = ['image', 'write', 'split', 'eyes', 'guess'].flatMap((t) => [t, t, t]).sort(() => Math.random() - 0.5);
    const match = { sock, ch, types, round: 0, score: [0, 0], question: null };
    matches.set(from, match);
    sock.sendMessage(from, { text: `⚔️ *بدأ التحدي!*\n${tag(ch.fa)} ضد ${tag(ch.fb)}\n\n> ${ROUNDS} فعالية، و30 ثانية لكل جواب.`, mentions: [ch.fa, ch.fb] })
        .catch(() => {}).then(() => setTimeout(() => nextRound(from, match), 3000));
}

const pick = (list) => list[Math.floor(Math.random() * list.length)];

async function buildQuestion(type) {
    if (type === 'write' || type === 'split') {
        const word = pick(words);
        return type === 'write'
            ? { text: `✍️ *كتابة*\nاكتب: ${word}`, answers: [word], shown: word }
            : { text: `✂️ *تفكيك*\nفكك: ${word}`, split: word, shown: [...word.replace(/\s/g, '')].join(' ') };
    }
    const titles = { image: '🖼️ *معرفة الصورة*', eyes: '👁️ *عين*', guess: '🕵️ *خمن الشخصية*' };
    try {
        const character = pick(CHARACTERS);
        const suffix = type === 'eyes' ? ' anime eyes close up' : ' anime';
        const [image] = await getImages(character.q + suffix, 1, character.q);
        if (!image) throw new Error('no image');
        return { text: `${titles[type]}\nمن هذه الشخصية؟`, image: type === 'guess' ? await pixelate(image, 18) : image, answers: [...character.ar, ...character.en], shown: character.ar[0] };
    } catch (e) { return buildQuestion('write'); }
}

async function nextRound(from, match) {
    if (matches.get(from) !== match) return;
    const [x, y] = match.score;
    if ((match.round >= ROUNDS && x !== y) || match.round >= MAX_ROUNDS) return finish(from, match);
    const type = match.types[match.round] || pick(match.types);
    match.round++;
    try {
        const q = await buildQuestion(type);
        if (matches.get(from) !== match) return;   // انسحب أحدهما أثناء التحضير
        const caption = `${q.text}\n\n> الفعالية ${match.round} ┊ ⏳ 30 ثانية`;
        await match.sock.sendMessage(from, q.image ? { image: Buffer.isBuffer(q.image) ? q.image : { url: q.image }, caption } : { text: caption });
        match.question = q;
        q.timer = setTimeout(async () => {
            if (match.question !== q) return;
            match.question = null;
            await match.sock.sendMessage(from, { text: `⏰ انتهى الوقت. الإجابة: ${q.shown}` }).catch(() => {});
            nextRound(from, match);
        }, ANSWER_TIME);
    } catch (e) {
        console.error('خطأ فعالية التحدي:', e?.message || e);
        setTimeout(() => nextRound(from, match), 5000);
    }
}

async function finish(from, match) {
    matches.delete(from);
    const { ch, score: [x, y], sock } = match;
    const g = data[from];
    const draw = x === y;
    const winner = x >= y ? ch.a : ch.b;
    const loser = x >= y ? ch.b : ch.a;
    rate(g, winner, loser, draw);
    drop(g, ch);
    const result = draw ? '🤝 انتهى التحدي بالتعادل، نقطة لكل نقابة.' : `🏆 فازت نقابة ${tag(winner)} (+3)\nوخسرت نقابة ${tag(loser)} (-1)`;
    await sock.sendMessage(from, { text: `${result}\n\n> النتيجة: ${x} - ${y}`, mentions: [winner, loser] }).catch(() => {});
}

// موعد التحدي وأجوبة المتنافسين (رسائل بدون نقطة)
export async function handleKingdomAnswer({ sock, msg, from, sender, trimmedBody, bank }) {
    const g = data[from];
    if (!g?.challenges?.length) return false;

    const draft = g.challenges.find((c) => c.status === 'date' && same(c.a, sender) && c.bot === botOf(sock));
    if (draft) {
        const time = parseDate(trimmedBody);
        if (!time) return false;
        await enqueue(from, async () => {
            if (draft.status !== 'date') return;
            if (((await bank.get(sender)) || 0) < FEE) { drop(g, draft); await sock.sendMessage(from, { text: '❌ رصيدك لا يكفي للتحدي.' }); return; }
            await bank.add(sender, -FEE);
            Object.assign(draft, { status: 'pending', time }); save();
            await sendChallenge(sock, from, draft, msg);

        });
        return true;
    }

    const match = matches.get(from);
    const q = match?.question;
    if (!q || match.sock !== sock) return false;
    const side = same(sender, match.ch.fa) ? 0 : same(sender, match.ch.fb) ? 1 : -1;
    if (side < 0) return false;
    let right;
    if (q.split) {
        const parts = trimmedBody.split(/\s+/);
        right = parts.every((p) => [...p].length === 1) && normAr(parts.join('')) === normAr(q.split.replace(/\s/g, ''));
    } else right = q.answers.some((answer) => normAr(answer) === normAr(trimmedBody));
    if (!right) return false;
    clearTimeout(q.timer);
    match.question = null;
    match.score[side]++;
    await sock.sendMessage(from, { text: `✅ ${tag(sender)} أجاب صح.\n> النتيجة: ${match.score[0]} - ${match.score[1]}`, mentions: [sender] }, { quoted: msg }).catch(() => {});
    setTimeout(() => nextRound(from, match), 3000);
    return true;
}

async function tick(sock, bank, from, now = Date.now()) {
    const g = data[from];
    resetSeason(g, now);
        for (const ch of [...(g.challenges || [])]) {
            if (ch.bot !== botOf(sock)) continue;
            const points = bank.forGroup(from);
            const both = [ch.a, ch.b];
            const say = (text) => sock.sendMessage(from, { text, mentions: both }).catch(() => {});
            if (ch.status === 'date' && now - ch.created > WAIT) drop(g, ch);
            else if (ch.status === 'pending' && now >= ch.time) {
                drop(g, ch);
                await points.add(ch.a, FEE);
                await say(`⌛ أُلغي تحدي ${tag(ch.a)} لأن ${tag(ch.b)} لم يرد، ورجعت النقاط.`);
            } else if (ch.status === 'accepted' && now >= ch.time) {
                Object.assign(ch, { status: 'waiting', until: now + WAIT }); save();
                await say(`🔔 *حان وقت التحدي!*\n${tag(ch.a)} ${tag(ch.b)}\nأمامكم 10 دقائق: \`.اختار_للتحدي انا\` أو منشن عضو.`);
            } else if (ch.status === 'waiting' && now >= ch.until) {
                drop(g, ch);
                if (!ch.fa && !ch.fb) {
                    await points.add(ch.a, FEE); await points.add(ch.b, FEE);
                    await say(`🚫 أُلغي التحدي لعدم حضور ${tag(ch.a)} و${tag(ch.b)}، ورجعت النقاط.`);
                } else {
                    const winner = ch.fa ? ch.a : ch.b;
                    const loser = ch.fa ? ch.b : ch.a;
                    rate(g, winner, loser); save();
                    await say(`🏆 فازت نقابة ${tag(winner)} (+3) لغياب ${tag(loser)} (-1).`);
                }
            } else if (ch.status === 'playing' && !matches.has(from)) startMatch(sock, from, ch);   // بانتظار دورها أو بعد إعادة التشغيل
        }
}

// حذف النقابة مع دعواتها وتحدياتها، وإرجاع رسوم التحديات لأصحابها
async function removeGuild(g, guild, bank) {
    const { leader } = guild;
    for (const ch of [...(g.challenges || [])]) {
        if (!same(ch.a, leader) && !same(ch.b, leader)) continue;
        drop(g, ch);
        // المعلق: ترجع للمتحدي. المقبول: ترجع للطرف الآخر
        if (ch.status === 'pending') await bank.add(ch.a, FEE);
        else if (ACTIVE.includes(ch.status)) await bank.add(same(ch.a, leader) ? ch.b : ch.a, FEE);
    }
    g.guilds = g.guilds.filter((x) => x !== guild);
    g.invites = g.invites.filter((i) => !same(i.by, leader));
    save();
}

// خروج القائد من المجموعة: تنتقل القيادة لأقدم عضو، أو تُحل النقابة
async function leaderLeft(sock, bank, from, ids) {
    const g = data[from];
    const gone = (j) => ids.some((id) => same(id, j));
    for (const guild of [...(g?.guilds || [])]) {
        const old = guild.leader;
        if (!gone(old)) continue;
        const heir = guild.members.find((m) => !gone(m));
        let text;
        if (!heir) {
            const match = matches.get(from);
            if (match && (same(match.ch.a, old) || same(match.ch.b, old))) { clearTimeout(match.question?.timer); matches.delete(from); }
            await removeGuild(g, guild, bank.forGroup(from));
            text = `💥 غادر القائد ${tag(old)}، فحُلّت نقابته تلقائياً.`;
        } else {
            guild.leader = heir;
            guild.members = guild.members.filter((m) => !same(m, old));
            g.invites = g.invites.filter((i) => !same(i.by, old));
            for (const ch of [...(g.challenges || [])]) {
                if (ch.status === 'date' && same(ch.a, old)) { drop(g, ch); continue; }
                if (same(ch.a, old)) ch.a = heir;
                if (same(ch.b, old)) ch.b = heir;
                if (ch.status !== 'playing') {
                    if (same(ch.fa, old)) delete ch.fa;
                    if (same(ch.fb, old)) delete ch.fb;
                }
            }
            save();
            text = `👑 غادر القائد ${tag(old)}، وانتقلت قيادة النقابة إلى ${tag(heir)}.`;
        }
        await sock.sendMessage(from, { text, mentions: heir ? [old, heir] : [old] }).catch(() => {});
    }
}

const tickers = new Map();
export function setupKingdomChallenges(sock, bank, wordList) {
    if (wordList?.length) words = wordList;
    sock.ev.on('group-participants.update', ({ id, action, participants }) => {
        if (action !== 'remove') return;
        const ids = (participants || []).flatMap((p) => (typeof p === 'string' ? [p] : [p?.id, p?.phoneNumber, p?.lid, p?.jid])).filter(Boolean);
        enqueue(id, () => leaderLeft(sock, bank, id, ids));
    });
    sock.ev.on('connection.update', ({ connection }) => {
        if (connection === 'close') { clearInterval(tickers.get(sock)); tickers.delete(sock); return; }
        if (connection !== 'open' || tickers.has(sock)) return;
        tickers.set(sock, setInterval(() => {
            for (const from of Object.keys(data)) enqueue(from, () => tick(sock, bank, from));
        }, 20000));
    });
}
