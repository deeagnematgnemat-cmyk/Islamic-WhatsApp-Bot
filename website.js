// موقع التنصيب: يعمل على نفس سيرفر البوت
import { randomUUID } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { webStats, webInstall } from './subbot.js';

const BANK_PAGE = readFileSync(new URL('./bankpage.html', import.meta.url), 'utf8');

const jobs = new Map();   // رمز سري -> حالة الربط

const C = 'AF93 AL355 DZ213 AD376 AO244 AG1268 AR54 AM374 AU61 AT43 AZ994 BS1242 BH973 BD880 BB1246 BY375 BE32 BZ501 BJ229 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 CZ420 DK45 DJ253 DM1767 DO1809 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FJ679 FI358 FR33 GA241 GM220 GE995 DE49 GH233 GR30 GD1473 GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IL972 IT39 JM1876 JP81 JO962 KZ7 KE254 KI686 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MR222 MU230 MX52 FM691 MD373 MC377 MN976 ME382 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NZ64 NI505 NE227 NG234 KP850 MK389 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 PR1787 QA974 RO40 RU7 RW250 KN1869 LC1758 VC1784 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TT1868 TN216 TR90 TM993 TV688 UG256 UA380 AE971 GB44 US1 UY598 UZ998 VU678 VA379 VE58 VN84 YE967 ZM260 ZW263';

// تساقط خفيف للثلج والورود + صوت النقرة (مشترك بين الصفحات)
const FX = `<canvas id="fx" aria-hidden="true" style="position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:9"></canvas>
<script>
(()=>{const c=document.getElementById('fx'),g=c.getContext('2d');let W,H;
const size=()=>{W=c.width=innerWidth;H=c.height=innerHeight};size();addEventListener('resize',size);
const P=Array.from({length:34},(_,i)=>({x:Math.random()*W,y:Math.random()*H,r:i%3?1+Math.random()*1.8:4+Math.random()*4,v:.3+Math.random()*.6,a:Math.random()*6,p:!(i%3)}));
(function draw(){g.clearRect(0,0,W,H);for(const f of P){f.y+=f.v;f.a+=.012;f.x+=Math.sin(f.a)*.45;if(f.y>H+10){f.y=-10;f.x=Math.random()*W}
g.save();g.translate(f.x,f.y);g.beginPath();
if(f.p){g.rotate(f.a);g.fillStyle='rgba(178,112,255,.7)';g.ellipse(0,0,f.r,f.r*.5,0,0,7)}else{g.fillStyle='rgba(255,255,255,.65)';g.arc(0,0,f.r,0,7)}
g.fill();g.restore()}requestAnimationFrame(draw)})();
let ac;addEventListener('click',()=>{try{ac=ac||new(window.AudioContext||window.webkitAudioContext)();ac.resume();
const o=ac.createOscillator(),v=ac.createGain(),t=ac.currentTime;o.frequency.setValueAtTime(900,t);o.frequency.exponentialRampToValueAtTime(320,t+.07);
v.gain.setValueAtTime(.18,t);v.gain.exponentialRampToValueAtTime(.001,t+.09);o.connect(v).connect(ac.destination);o.start(t);o.stop(t+.1)}catch(e){}},true)})();
</script>`;

// صفحة الأوامر: تُقرأ من نصوص أقسام البوت نفسها (بدون قسم المطور)
const SOURCES = [
    ['الحماية', 'index.js', 'text1'], ['الترفيه والألعاب', 'index.js', 'entAndGamesText'], ['البنك والنقاط', 'index.js', 'bankMenuText'],
    ['الإسلامي', 'index.js', 'islamText'], ['الضحك', 'index.js', 'funText'], ['المجموعات', 'index.js', 'groupExtText'],
    ['الإدارة', 'index.js', 'adminMenuText'], ['الكشف', 'index.js', 'detectorMenuText'], ['الألقاب', 'index.js', 'titleMenuText'],
    ['الملصقات', 'index.js', 'stickerMenuText'], ['الملصقات', 'features.js', 'STICKER_SECTION'], ['التنصيب', 'subbot.js', 'SECTION_TEXT'],
    ['التنزيل', 'features.js', 'DOWNLOAD_SECTION'], ['الذكاء الاصطناعي', 'features.js', 'AI_SECTION'], ['الصور', 'features.js', 'IMAGE_SECTION'],
    ['الفرعي', 'subbot.js', '`🔧'], ['الأدوات', 'tools.js', 'TOOLS_SECTION'], ['الممالك', 'kingdoms.js', 'SECTION_TEXT'], ['الطوارئ', 'emergency.js', 'SECTION_TEXT'],
];
const esc = (t) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function readSection(file, name) {
    const src = readFileSync(new URL('./' + file, import.meta.url), 'utf8');
    const start = name.startsWith('`') ? src.indexOf(name) : src.search(new RegExp('\\b' + name + '\\s*=\\s*`'));
    if (start < 0) return '';
    const m = /`((?:\\[\s\S]|[^`\\])*)`/.exec(src.slice(start));
    return m ? m[1].replace(/\\`/g, '`') : '';
}
function commandsList() {
    const groups = new Map();
    for (const [title, file, name] of SOURCES) {
        const set = groups.get(title) || groups.set(title, new Map()).get(title);
        for (const line of readSection(file, name).split('\n')) {
            if (!/^\s*(◦|>|⚙️)/.test(line)) continue;
            const clean = line.replace(/`/g, '').split('↞')[0].replace(/\s*\([^)]*\$\{[^)]*\)/g, '');
            for (const part of clean.split(/\s*(?:\||\/| أو )\s*(?=\.)/)) {
                const at = part.indexOf('.');
                if (at >= 0) set.set(part.slice(at).trim(), part.slice(at).trim().match(/^\.[^\s<\[]+/)?.[0]);
            }
        }
    }
    return [...groups].filter(([, set]) => set.size);
}
const commandsPage = () => `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Eren Bot | الأوامر</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@500;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}:root{color-scheme:dark}body{margin:0;background:#09070f;color:#eee6ff;font-family:Tajawal,sans-serif}main{max-width:500px;margin:auto;padding-bottom:30px}
header{aspect-ratio:1024/520;background:linear-gradient(transparent 60%,#09070f),url(/bg.webp?v=3) 0 -0px/100% auto;background-position:0 17%;display:flex;align-items:flex-end;justify-content:center}
h1{margin:0;color:#c79bff;text-shadow:0 0 14px #8b3dff}
a.back{display:block;margin:14px;padding:12px;text-align:center;color:#fff;text-decoration:none;border:1px solid #a66bff;border-radius:30px;background:#2a1249;box-shadow:0 0 12px #8b3dff88}
details{margin:10px 14px;border:1px solid #6f46a8;border-radius:22px 4px;background:#120d1ccc;overflow:hidden}
summary{padding:14px 18px;font-weight:700;font-size:18px;cursor:pointer;display:flex;justify-content:space-between;list-style:none}
summary small{color:#c79bff}details[open] summary{background:#2a1249}
.g{display:flex;flex-wrap:wrap;gap:8px;padding:14px}
.g button{flex:1 1 auto;font:inherit;color:#eee6ff;background:#1b1230;border:1px solid #4d2f7a;border-bottom:3px solid #8b3dff;border-radius:12px;padding:10px 12px;cursor:pointer}
#toast{position:fixed;bottom:20px;left:50%;transform:translateX(-50%);background:#8b3dff;color:#fff;border-radius:20px;padding:8px 20px;z-index:10}[hidden]{display:none}
</style></head><body><main><header><h1>الأوامر</h1></header>
${commandsList().map(([title, set]) => `<details><summary>${title}<small>${set.size}</small></summary><div class="g">${[...set].map(([use, cmd]) => `<button data-c="${esc(cmd || use)}">${esc(use)}</button>`).join('')}</div></details>`).join('')}
<a class="back" href="/">الرئيسية</a></main><div id="toast" role="status" hidden>تم النسخ</div>
${FX}
<script>let t;document.querySelectorAll('[data-c]').forEach(b=>b.onclick=()=>navigator.clipboard.writeText(b.dataset.c).then(()=>{const e=document.getElementById('toast');e.hidden=false;clearTimeout(t);t=setTimeout(()=>e.hidden=true,1200)}).catch(()=>{}));</script>
</body></html>`;

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Eren Bot | تنصيب</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@500;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}:root{color-scheme:dark}body{margin:0;background:#09070f;color:#eee6ff;font-family:Tajawal,sans-serif;text-align:center}
main{max-width:500px;margin:auto}#art{position:relative;container-type:inline-size}#art>img{display:block;width:100%;height:auto}
#art>.o,#art>button,#art>.nav{position:absolute;margin:0;border:0;padding:0;font:inherit;color:inherit}
.o{display:flex;flex-direction:column;justify-content:center;align-items:center}
.n{font-size:4.2cqw;font-weight:700;color:#b98cff!important}
.nav{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:.6cqw;color:#eee6ff;text-decoration:none;font-size:2cqw!important;font-weight:700;border-radius:2cqw}.nav svg{width:3.4cqw;height:3.4cqw;fill:#d9c2ff}
select option{background:#160d26}select.o{appearance:none;background:transparent;font-size:2.4cqw!important;direction:rtl}input.o{background:transparent;border:0;font-size:3.8cqw!important;text-align:left;outline-color:#a66bff}
#go{background:transparent;cursor:pointer;border-radius:4cqw!important}#go:disabled{background:#0009}button:focus-visible{outline:2px solid #c79bff}
section{padding:0 18px 30px;line-height:1.9}section:has(#full:empty):has(#msg:empty){height:0;padding:0;overflow:hidden}#code{direction:ltr;display:flex;gap:5px;justify-content:center}
#code span{width:36px;line-height:46px;border-radius:8px;border:2px solid #a66bff;background:#1b1230;font-size:20px;font-weight:700}
#copy{font:inherit;color:#fff;background:#5b21b6;border:1px solid #c79bff;border-radius:10px;padding:10px 30px;margin-top:14px}
ol{text-align:right}[hidden]{display:none!important}
a:focus-visible{outline:2px solid #c79bff}
</style></head><body><main><div id="art">
<img src="/bg.webp?v=3" width="1024" height="1536" alt="Eren Bot: يمكنك إنهاء الربط من الأجهزة المرتبطة، ولا تشارك رمز التفعيل.">
<a class="nav" href="/" aria-label="الرئيسية" style="left:83.40%;top:1.17%;width:13.09%;height:5.53%"></a>
<a class="nav" href="/developers" aria-label="المطورين" style="left:71.29%;top:1.43%;width:11.23%;height:5.21%"></a>
<a class="nav" href="/commands" style="left:50.78%;top:1.76%;width:14.16%;height:4.69%"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 5h3v3H3zm5 0h13v3H8zM3 10.5h3v3H3zm5 0h13v3H8zM3 16h3v3H3zm5 0h13v3H8z"/></svg>الأوامر</a>
<b class="o n" id="free" style="left:15.33%;top:46.88%;width:7.81%;height:2.86%">-</b>
<b class="o n" id="installed" style="left:46.19%;top:47.01%;width:7.81%;height:2.86%">-</b>
<b class="o n" id="max" style="left:77.64%;top:46.88%;width:7.81%;height:2.86%">-</b>
<select class="o" id="cc" aria-label="الدولة" style="left:71.90%;top:56.51%;width:22.60%;height:2.86%"></select>
<input class="o" id="num" type="tel" inputmode="numeric" dir="ltr" placeholder="7XXXXXXXX" aria-label="رقمك بدون رمز الدولة" style="left:36.62%;top:61.72%;width:46.88%;height:2.99%">
<button id="go" aria-label="احصل على رمز التفعيل" style="left:19.04%;top:82.29%;width:62.11%;height:6.12%"></button>
</div><section>
<p id="full" dir="ltr"></p><p id="msg" role="status"></p><div id="code"></div><button id="copy" hidden>نسخ الرمز</button>
<ol id="steps" hidden><li>افتح واتساب ثم «الأجهزة المرتبطة»</li><li>اضغط «ربط جهاز»</li><li>اختر «الربط برقم الهاتف»</li><li>أدخل الرمز خلال 3 دقائق</li></ol>
</section></main>
<script>
const $=id=>document.getElementById(id);let code='',timer;
const names=new Intl.DisplayNames(['ar'],{type:'region'});
'${C}'.split(' ').map(x=>[x.slice(0,2),x.slice(2)]).sort((a,b)=>names.of(a[0]).localeCompare(names.of(b[0]),'ar')).forEach(([k,d])=>{
const flag=String.fromCodePoint(...[...k].map(c=>127397+c.charCodeAt()));$('cc').add(new Option(flag+' '+names.of(k)+' (+'+d+')',d,k==='JO',k==='JO'))});
const full=()=>$('cc').value+$('num').value.replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/\\D/g,'').replace(/^0+/,'');
$('cc').onchange=$('num').oninput=()=>$('full').textContent=$('num').value?'+'+full():'';
async function stats(){try{const s=await(await fetch('/api/stats')).json();for(const k in s)$(k).textContent=s[k]}catch(e){}}
stats();setInterval(stats,10000);
$('go').onclick=async()=>{
clearInterval(timer);$('go').disabled=true;$('msg').scrollIntoView({behavior:'smooth'});$('msg').textContent='جاري تجهيز الكود...';$('code').textContent='';$('copy').hidden=$('steps').hidden=true;
try{const r=await(await fetch('/api/install',{method:'POST',body:full()})).json();
if(r.error)throw new Error(r.error);
code=r.code.replace(/-/g,'');for(const c of code){const s=document.createElement('span');s.textContent=c;$('code').append(s)}
$('copy').hidden=$('steps').hidden=false;$('msg').textContent='هذا رمز التفعيل الخاص بك';$('msg').scrollIntoView({behavior:'smooth'});
timer=setInterval(async()=>{try{const t=await(await fetch('/api/status?id='+r.id)).json();if(t.state==='waiting')return;
clearInterval(timer);$('code').textContent='';$('copy').hidden=$('steps').hidden=true;stats();
$('msg').textContent=t.state==='connected'?'✅ تم تنصيب البوت بنجاح. أرسل .بوت لتجربته.':'انتهت المهلة، اطلب كوداً جديداً.'}catch(e){}},3000)
}catch(e){$('msg').textContent=e.message}
$('go').disabled=false};
$('copy').onclick=()=>navigator.clipboard.writeText(code).then(()=>$('msg').textContent='تم نسخ الكود').catch(()=>{});
</script>${FX}</body></html>`;

// صفحة التواصل مع المطورين: الصورة وفوقها أزرار بنفس مواضعها (الأبعاد من صورة 1024×1536)
const CHANNEL = 'https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04';
const MIDORIYA = '963998598832';
const EREN = '962796163926';
const spot = (x, y, w, h, href, label, text = '', cls = '') => `<a class="${cls}" href="${href}" target="_blank" rel="noopener" aria-label="${label}" style="left:${(x / 10.24).toFixed(2)}%;top:${(y / 15.36).toFixed(2)}%;width:${(w / 10.24).toFixed(2)}%;height:${(h / 15.36).toFixed(2)}%">${text}</a>`;
const DEV_PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Eren Bot | المطورين</title>
<style>
body{margin:0;background:#09070f;font-family:Tahoma,sans-serif}main{max-width:500px;margin:auto;position:relative;container-type:inline-size}
img{display:block;width:100%;height:auto}#back{display:block;margin:14px auto;width:80%;padding:13px;text-align:center;color:#fff;text-decoration:none;font-weight:700;border:1px solid #a66bff;border-radius:30px;background:#2a1249;box-shadow:0 0 12px #8b3dff88}
main a{position:absolute;border-radius:3cqw;-webkit-tap-highlight-color:#a66bff55}a:focus-visible{outline:2px solid #c79bff}
.num{display:flex;align-items:center;justify-content:center;direction:ltr;background:#0b0712;color:#fff;text-decoration:none;font-size:2.8cqw;font-weight:700;white-space:nowrap}
</style></head><body><main>
<img src="/developers.webp?v=3" alt="Eren Bot: المطوران Izuku Midoriya و Eren Yeager">
${spot(32, 404, 212, 96, CHANNEL, 'رابط القناة')}
${spot(523, 404, 214, 96, 'https://wa.me/' + EREN, 'قسم الشكاوى')}
${spot(133, 1038, 280, 45, 'https://wa.me/' + MIDORIYA, 'تواصل عبر واتساب مع Izuku Midoriya')}
${spot(150, 1093, 246, 31, 'https://wa.me/' + MIDORIYA, 'رقم Izuku Midoriya', '+963 998 598 832', 'num')}
${spot(617, 1038, 280, 45, 'https://wa.me/' + EREN, 'تواصل عبر واتساب مع Eren Yeager')}
${spot(634, 1093, 246, 31, 'https://wa.me/' + EREN, 'رقم Eren Yeager', '+962 7 9616 3926', 'num')}
${spot(423, 1310, 224, 41, 'https://wa.me/' + EREN, 'إرسال الشكوى')}
${spot(743, 1311, 199, 41, CHANNEL, 'الانتقال إلى القناة')}
</main>
<a id="back" href="/">رجوع لصفحة التنصيب</a>
${FX}
</body></html>`;

const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };

const KINGDOM_FILES = {
    '/kingdom': ['kingdom.html', 'text/html; charset=utf-8'],
    '/kingdom/video.mp4': ['kingdom-video.mp4', 'video/mp4'],
    '/kingdom/eren.jpg': ['kingdom-eren.jpg', 'image/jpeg'],
    '/kingdom/goku.jpg': ['kingdom-goku.jpg', 'image/jpeg'],
    '/kingdom/england.jpg': ['kingdom-england.jpg', 'image/jpeg'],
    '/kingdom/iceland.jpg': ['kingdom-iceland.jpg', 'image/jpeg'],
};

// ترجع true إذا عالجت الطلب
export function handleWebsite(req, res, mainNumber, bankData) {
    const url = new URL(req.url, 'http://x');
    // موقع مملكة ڤينلاند
    // يقبل /kingdom/ و /Kingdom وأي رمز زائد يلتصق بآخر الرابط
    const path = url.pathname.toLowerCase();
    const key = KINGDOM_FILES[path] ? path : path.startsWith('/kingdom') ? '/kingdom' : null;
    if (req.method === 'GET' && key) {
        const [name, type] = KINGDOM_FILES[key];
        const data = readFileSync(new URL('./' + name, import.meta.url));
        const range = /^bytes=(\d+)-(\d*)$/.exec(req.headers.range || '');   // يحتاجه تشغيل الفيديو على الجوال
        const start = range ? Number(range[1]) : 0;
        const end = range && range[2] ? Math.min(Number(range[2]), data.length - 1) : data.length - 1;
        if (start > end) { res.writeHead(416); res.end(); return true; }
        res.writeHead(range ? 206 : 200, { 'Content-Type': type, 'Accept-Ranges': 'bytes', 'Content-Length': end - start + 1, ...(range ? { 'Content-Range': `bytes ${start}-${end}/${data.length}` } : {}) });
        res.end(data.subarray(start, end + 1));
        return true;
    }
    if (req.method === 'GET' && url.pathname === '/bank') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(BANK_PAGE);
        return true;
    }
    if (req.method === 'GET' && url.pathname === '/api/bank') return json(res, 200, bankData()), true;
    if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PAGE);
        return true;
    }
    if (req.method === 'GET' && url.pathname === '/commands') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(commandsPage());
        return true;
    }
    if (req.method === 'GET' && url.pathname === '/developers') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(DEV_PAGE);
        return true;
    }
    if (url.pathname === '/developers.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=86400' });
        res.end(readFileSync(['./developers-purple.webp'].map((f) => new URL(f, import.meta.url)).find((f) => existsSync(f))));
        return true;
    }
    if (url.pathname === '/bg.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=86400' });
        // صورة التصميم الجديد
        const bg = ['./site-purple.webp'].map((f) => new URL(f, import.meta.url)).find((f) => existsSync(f));
        res.end(bg ? readFileSync(bg) : '');
        return true;
    }
    if (url.pathname === '/api/stats') return json(res, 200, webStats()), true;
    if (url.pathname === '/api/status') return json(res, 200, { state: jobs.get(url.searchParams.get('id')) || 'failed' }), true;
    if (url.pathname !== '/api/install' || req.method !== 'POST') return false;

    const ip = String(req.headers['x-forwarded-for'] || req.socket.remoteAddress).split(',').pop().trim();
    let body = '';
    req.on('data', (d) => { body += d; if (body.length > 20) req.destroy(); });
    req.on('end', async () => {
        const number = body.trim();
        if (!/^\d{8,15}$/.test(number) || number === mainNumber) return json(res, 400, { error: 'الرقم غير صالح.' });
        const id = randomUUID();
        jobs.set(id, 'waiting');
        setTimeout(() => jobs.delete(id), 10 * 60 * 1000).unref();
        try { json(res, 200, { id, code: await webInstall(number, (s) => jobs.set(id, s)) }); }
        catch (e) { json(res, 400, { error: e.message }); }
    });
    return true;
}

