import { generateWAMessageFromContent, prepareWAMessageMedia } from '@yemo-dev/yebail';

let handler = async (m, { conn, usedPrefix }) => {
    const imageUrl = 'https://i.postimg.cc/q7SjJpYy/eren-pfp.jpg'; 
    let mediaMessage;
    
    try {
        mediaMessage = await prepareWAMessageMedia(
            { image: { url: imageUrl } }, 
            { upload: conn.waUploadToServer }
        );
    } catch (e) {
        mediaMessage = null;
    }

    const captionText = `🍷 *أَهْـلاً بِـكَ فِي عَالَمِ 𝐸𝓇𝑒𝓃 𝐵𝑜𝓉* 🍷

*❐═━━━═╊⊰🍷⊱╉═━━━═❐*

> 🔮︙الـمُـسـتـخـدم → @${m.sender.split('@')[0]}
> 🎯︙حالة النظام → يعمل بكفاءة عالية 🟢
> 👨🏻‍💻︙الــمـطـور → 𝐸𝓇𝑒𝓃 (962796163926)
> 📊︙عدد الأوامر → 11 قسمًا رسميًا
> 
> ♟️ *"الهيبةُ ليستْ بصَخبِ الـحُضور،*
> *"بل بالتأثيرِ الصَّامِتِ الذي يترُكُ أثراً لا يُـنْسَى."*
> ✦ لا نَسْعَى خَلْفَ الأَضْوَاءِ.. بَلْ نَدَعُ النَّتَائِجَ هِيَ مَنْ تَتَكَلَّمُ.

*❐═━━━═╊⊰🍷⊱╉═━━━═❐*

⚙️ *اضغط على القائمة التفاعلية أدناه لاختيار القسم الفعّال:*`;

    const interactiveMessage = {
        body: { text: captionText },
        footer: { text: "『✦』 𝐸𝓇𝑒𝓃 🍷 𝐵𝑜𝓉 『✦』" },
        header: {
            title: "⋆｡˚ ❀ قَـائِـمَـةُ الأَقْـسَـامِ الرَّسْمِيَّة ❀ ˚｡⋆",
            hasMediaAttachment: !!mediaMessage,
            ...(mediaMessage ? { imageMessage: mediaMessage.imageMessage } : {})
        },
        nativeFlowMessage: {
            buttons: [
                {
                    name: "single_select",
                    buttonParamsJson: JSON.stringify({
                        title: "⋆｡˚ ❀ 📜 اخـتـر قـسـمًـا مـن الـقـائـمـة ❀ ˚｡⋆",
                        sections: [
                            {
                                title: "⋆｡˚ ❀ الأقـسـام الـرئـيـسـيـة لـلـبـوت ❀ ˚｡⋆",
                                rows: [
                                    { title: "🛡️ 1. ⋆｡˚ ❀ الـحـمـايـة ❀ ˚｡⋆", description: "أوامر الحظر، منع الروابط، وتصفير الإنذارات", id: `${usedPrefix}1` },
                                    { title: "🎉 2. ⋆｡˚ ❀ الـتـرفـيـه والألـعـاب ❀ ˚｡⋆", description: "ألعاب التفكيك، الترتيب والزواج", id: `${usedPrefix}2` },
                                    { title: "💳 3. ⋆｡˚ ❀ الـبـنـك والـنـقـاط ❀ ˚｡⋆", description: "كشف الحساب، التحويل، والمكافآت اليومية", id: `${usedPrefix}3` },
                                    { title: "🕌 4. ⋆｡˚ ❀ الـقـسـم الإسـلامـي ❀ ˚｡⋆", description: "قرآن، أدعية، أذكار وأحاديث نبوية", id: `${usedPrefix}4` },
                                    { title: "😂 5. ⋆｡˚ ❀ قـسـم الـضـحـك ❀ ˚｡⋆", description: "نكت، تساؤلات خيالية ومقولات", id: `${usedPrefix}5` },
                                    { title: "👥 6. ⋆｡˚ ❀ قـسـم الـمـجـمـوعـات ❀ ˚｡⋆", description: "ألقاب الجروب، التفاعلات والتوب", id: `${usedPrefix}6` },
                                    { title: "♟️ 7. ⋆｡˚ ❀ قـسـم الـمـطـور ❀ ˚｡⋆", description: "أوامر التحكم بالمطور والنظام", id: `${usedPrefix}7` },
                                    { title: "⚡ 8. ⋆｡˚ ❀ الإدارة ❀ ˚｡⋆", description: "قفل وفتح الجروب، الطرد والترقية", id: `${usedPrefix}8` },
                                    { title: "🔎 9. ⋆｡˚ ❀ قـسـم الـكـشـف ❀ ˚｡⋆", description: "كشف وسائط العرض لمرة واحدة", id: `${usedPrefix}9` },
                                    { title: "👑 10. ⋆｡˚ ❀ قـسـم الألـقـاب ❀ ˚｡⋆", description: "إضافة وحجز الألقاب للأعضاء", id: `${usedPrefix}10` },
                                    { title: "🎨 11. ⋆｡˚ ❀ قـسـم الـمـلـصـقـات ❀ ˚｡⋆", description: "صنع ملصقات نصية، متحركة وحزم", id: `${usedPrefix}11` }
                                ]
                            }
                        ]
                    })
                },
                {
                    name: "cta_url",
                    buttonParamsJson: JSON.stringify({
                        display_text: "⋆｡˚ ❀ 📢 قـنـاة الـمـطـور ❀ ˚｡⋆",
                        url: "https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04",
                        merchant_url: "https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04"
                    })
                },
                {
                    name: "cta_url",
                    buttonParamsJson: JSON.stringify({
                        display_text: "⋆｡˚ ❀ 🌐 كـروب الـتـنـصـيـب ❀ ˚｡⋆",
                        url: "https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04",
                        merchant_url: "https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04"
                    })
                }
            ]
        }
    };

    const msg = generateWAMessageFromContent(
        m.chat,
        {
            viewOnceMessage: {
                message: {
                    interactiveMessage: interactiveMessage
                }
            }
        },
        { userJid: conn.user.jid, quoted: m }
    );

    await conn.relayMessage(m.chat, msg.message, { messageId: msg.key.id });
};

handler.help = ['بوت'];
handler.tags = ['main'];
handler.command = /^بوت$/i;

export default handler;
