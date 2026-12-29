import { botId, botFile, perBot, readRecord } from './botstore.js';
import { styled } from './forms.js';
// رادار البوتات: .كشف_البوتات و .طرد_البوتات
import fs from 'fs';

const FILE = './group_bots.json';
const store = perBot(() => readRecord(FILE));
const timers = new Map();
const save = () => { const id = botId(); if (!timers.has(id)) timers.set(id, setTimeout(() => { timers.delete(id); try { fs.writeFileSync(botFile(FILE), JSON.stringify(store)); } catch (e) {} }, 5000)); };

export const botRadarCommandNames = ['كشف_البوتات', 'طرد_البوتات'];

const num = (j) => String(j || '').split('@')[0].split(':')[0];
const unwrap = (m) => { while (m) { const x = m.ephemeralMessage || m.viewOnceMessage || m.viewOnceMessageV2 || m.documentWithCaptionMessage; if (!x) break; m = x.message; } return m; };

// يُستدعى لكل رسالة واردة: يسجّل أصحاب علامات البوتات
export function trackBots(sock, messages) {
    for (const msg of messages || []) {
        const { remoteJid: group, participant, participantAlt, id = '', fromMe } = msg?.key || {};
        if (fromMe || !participant || !group?.endsWith('@g.us')) continue;
        const m = unwrap(msg.message);
        if (!m) continue;
        const ctx = Object.values(m).find((v) => v?.contextInfo)?.contextInfo;
        const buttons = m.interactiveMessage || m.buttonsMessage || m.listMessage || m.templateMessage;   // لا يرسلها العضو العادي
        const sure = (id.startsWith('BAE5') && id.length === 16) || (!!buttons && !ctx?.isForwarded);
        const q = unwrap(ctx?.quotedMessage);
        const answersCommand = id.startsWith('3EB0') && /^[.!#/]/.test(q?.conversation || q?.extendedTextMessage?.text || '');
        if (!sure && !id.startsWith('3EB0')) continue;
        for (const n of [participant, participantAlt].filter(Boolean).map(num)) {
            const r = ((store[group] ||= {})[n] ||= { sure: false, replies: [] });
            if (sure) r.sure = true;
            if (answersCommand && !r.replies.includes(ctx.stanzaId)) r.replies = [...r.replies, ctx.stanzaId].slice(-2);
        }
        save();
    }
}

export async function handleBotRadar({ sock, from, sender, cmdBase, isSenderAdmin, isSenderDev, isDeveloper, mainNumber, subSocks, reply }) {
    const send = reply;
    reply = (text, mentions) => send(styled('📡', 'رادار البوتات', text), mentions);
    if (!botRadarCommandNames.includes(cmdBase)) return false;
    if (!isSenderAdmin && !isSenderDev) { await reply('❌ هذا الأمر مخصص للمشرفين والمطور فقط لا غير!'); return true; }
    try {
        const { participants } = await sock.groupMetadata(from);
        const ours = new Set(subSocks.flatMap((s) => [s.user?.id, s.user?.lid]).filter(Boolean).map(num));
        const me = [sock.user?.id, sock.user?.lid].filter(Boolean).map(num);
        const seen = store[from] || {};
        const bots = [], suspects = [];
        for (const p of participants) {
            const jids = [p.id, p.lid, p.phoneNumber, p.jid].filter(Boolean);
            const nums = jids.map(num);
            const phone = jids.find((j) => j.endsWith('@s.whatsapp.net')) || p.id;
            // مستثنون: هذا البوت، البوت الأساسي، المطورون، صاحب الأمر، مالك المجموعة
            if (nums.some((n) => me.includes(n) || n === mainNumber || n === num(sender)) || isDeveloper(phone, sock) || p.admin === 'superadmin') continue;
            const recs = nums.map((n) => seen[n]).filter(Boolean);
            if (nums.some((n) => ours.has(n)) || recs.some((r) => r.sure || r.replies.length >= 2)) bots.push(p.id);
            else if (recs.length) suspects.push(p.id);
        }
        const list = (a) => a.map((j, i) => `◦ ${i + 1}. @${num(j)}`).join('\n');

        if (cmdBase === 'كشف_البوتات') {
            if (!bots.length && !suspects.length) { await reply('📡 لم يرصد الرادار أي بوت حتى الآن.'); return true; }
            let text = '📡 *رادار البوتات*';
            if (bots.length) text += `\n\n🤖 بوتات (${bots.length}):\n${list(bots)}`;
            if (suspects.length) text += `\n\n❓ مشتبه بهم، قد يكونون على واتساب ويب (${suspects.length}):\n${list(suspects)}`;
            await reply(text, [...bots, ...suspects]);
            return true;
        }

        if (!bots.length) { await reply('📡 لا توجد بوتات مؤكدة لطردها.'); return true; }
        const res = await sock.groupParticipantsUpdate(from, bots, 'remove');
        const kicked = (res || []).filter((r) => String(r.status) === '200').length;
        await reply(kicked ? `✅ تم طرد ${kicked} من ${bots.length} بوت.` : '❌ تعذر الطرد، تأكد أن البوت مشرف.');
    } catch (e) {
        console.error('رادار البوتات:', e?.message || e);
        await reply('❌ تعذر تنفيذ الأمر، تأكد أن البوت مشرف.');
    }
    return true;
}
