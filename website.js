// موقع التنصيب: يعمل على نفس سيرفر البوت
import { randomUUID } from 'crypto';
import { readFileSync, existsSync } from 'fs';
import { webStats, webInstall } from './subbot.js';

const BANK_PAGE = readFileSync(new URL('./bankpage.html', import.meta.url), 'utf8');

const jobs = new Map();   // رمز سري -> حالة الربط

const C = 'AF93 AL355 DZ213 AD376 AO244 AG1268 AR54 AM374 AU61 AT43 AZ994 BS1242 BH973 BD880 BB1246 BY375 BE32 BZ501 BJ229 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 CZ420 DK45 DJ253 DM1767 DO1809 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FJ679 FI358 FR33 GA241 GM220 GE995 DE49 GH233 GR30 GD1473 GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IL972 IT39 JM1876 JP81 JO962 KZ7 KE254 KI686 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MR222 MU230 MX52 FM691 MD373 MC377 MN976 ME382 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NZ64 NI505 NE227 NG234 KP850 MK389 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 PR1787 QA974 RO40 RU7 RW250 KN1869 LC1758 VC1784 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TT1868 TN216 TR90 TM993 TV688 UG256 UA380 AE971 GB44 US1 UY598 UZ998 VU678 VA379 VE58 VN84 YE967 ZM260 ZW263';

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Eren Bot | تنصيب</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@500;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}:root{color-scheme:dark}body{margin:0;background:#080102;color:#ffecec;font-family:Tajawal,sans-serif;text-align:center}
main{max-width:500px;margin:auto}#art{position:relative;container-type:inline-size}#art>img{display:block;width:100%;height:max(150cqw,100svh)}
#art>.o,#art>button{position:absolute;margin:0;border:0;padding:0;font:inherit;color:inherit}
.o{display:flex;flex-direction:column;justify-content:center;align-items:center}
.hi{background:#04010d;font-size:3.1cqw;line-height:1.6}.n{font-size:6.4cqw;font-weight:700;background:transparent;color:#ff4d55!important}
select option{background:#160305}select.o{appearance:none;background:transparent;font-size:3.5cqw!important;direction:rtl}input.o{background:transparent;border:0;font-size:3.8cqw!important;text-align:left;outline-color:#ff2a3a}
#go{background:transparent;cursor:pointer;border-radius:4cqw!important}#go:disabled{background:#0009}button:focus-visible{outline:2px solid #ff6a72}
section{padding:0 18px 30px;line-height:1.9}section:has(#full:empty):has(#msg:empty){height:0;padding:0;overflow:hidden}#code{direction:ltr;display:flex;gap:5px;justify-content:center}
#code span{width:36px;line-height:46px;border-radius:8px;border:2px solid #ff2a3a;background:#24050a;font-size:20px;font-weight:700}
#copy{font:inherit;color:#fff;background:#9c0f1c;border:1px solid #ff6a72;border-radius:10px;padding:10px 30px;margin-top:14px}
ol{text-align:right}[hidden]{display:none!important}
#dev{position:absolute;left:10.25%;top:91.15%;width:79.59%;height:8.46%;background:url(/bg.webp?v=2) 50.24% 89.26%/125.65% 1181.5%;container-type:inline-size}
#dev span{position:absolute;left:17.8%;top:28%;width:64.4%;height:46%;display:flex;align-items:center;justify-content:space-between;padding:0 2cqw;background:#2a0307;border-radius:2cqw;color:#fff;font-size:4.6cqw;font-weight:700;text-shadow:0 0 1.5cqw #ff2a3a}
a:focus-visible{outline:2px solid #ff6a72}
</style></head><body><main><div id="art">
<img src="/bg.webp?v=2" alt="Eren Bot: بوابتك إلى عالم من الخدمات. يمكنك إنهاء الربط من الأجهزة المرتبطة، ولا تشارك رمز التفعيل.">
<b class="o n" id="free" style="left:20.02%;top:43.10%;width:8.30%;height:3.52%">-</b>
<b class="o n" id="installed" style="left:46.39%;top:43.10%;width:7.81%;height:3.52%">-</b>
<b class="o n" id="max" style="left:72.27%;top:43.10%;width:8.79%;height:3.52%">-</b>
<select class="o" id="cc" aria-label="الدولة" style="left:22.66%;top:53.65%;width:62.79%;height:3.26%"></select>
<input class="o" id="num" type="tel" inputmode="numeric" dir="ltr" placeholder="7XXXXXXXX" aria-label="رقمك بدون رمز الدولة" style="left:16.11%;top:61.00%;width:62.01%;height:3.26%">
<button id="go" aria-label="احصل على رمز التفعيل" style="left:20.51%;top:83.85%;width:59.08%;height:4.43%"></button>
<a id="dev" href="/developers"><span><b>»</b>تواصل مع المطورين<b>«</b></span></a>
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
</script></body></html>`;

// صفحة التواصل مع المطورين: الصورة وفوقها أزرار بنفس مواضعها (الأبعاد من صورة 1024×1536)
const CHANNEL = 'https://whatsapp.com/channel/0029VbAyOwm3mFY0ohjZCB04';
const MIDORIYA = '963998598832';
const EREN = '962796163926';
const spot = (x, y, w, h, href, label, text = '', cls = '') => `<a class="${cls}" href="${href}" target="_blank" rel="noopener" aria-label="${label}" style="left:${(x / 10.24).toFixed(2)}%;top:${(y / 15.36).toFixed(2)}%;width:${(w / 10.24).toFixed(2)}%;height:${(h / 15.36).toFixed(2)}%">${text}</a>`;
const DEV_PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Eren Bot | المطورين</title>
<style>
body{margin:0;background:#080102;font-family:Tahoma,sans-serif}main{max-width:500px;margin:auto;position:relative;container-type:inline-size}
img{display:block;width:100%;height:max(150cqw,calc(100svh - 12.7cqw))}#back{position:relative;display:block;margin:0 auto;width:79.59%;aspect-ratio:815/130;background:url(/bg.webp?v=2) 50.24% 89.26%/125.65% auto;container-type:inline-size}
#back span{position:absolute;left:17.8%;top:28%;width:64.4%;height:46%;display:flex;align-items:center;justify-content:space-between;padding:0 2cqw;background:#2a0307;border-radius:2cqw;color:#fff;font-size:4.6cqw;font-weight:700;text-shadow:0 0 1.5cqw #ff2a3a}
main a{position:absolute;border-radius:3cqw;-webkit-tap-highlight-color:#ff2a3a55}a:focus-visible{outline:2px solid #ff6a72}
.num{display:flex;align-items:center;justify-content:center;direction:ltr;background:#0d0203;color:#fff;text-decoration:none;font-size:2.8cqw;font-weight:700;white-space:nowrap}
</style></head><body><main>
<img src="/developers.webp" alt="Eren Bot: المطوران Izuku Midoriya و Eren Yeager">
${spot(32, 404, 212, 96, CHANNEL, 'رابط القناة')}
${spot(523, 404, 214, 96, 'https://wa.me/' + EREN, 'قسم الشكاوى')}
${spot(133, 1038, 280, 45, 'https://wa.me/' + MIDORIYA, 'تواصل عبر واتساب مع Izuku Midoriya')}
${spot(150, 1093, 246, 31, 'https://wa.me/' + MIDORIYA, 'رقم Izuku Midoriya', '+963 998 598 832', 'num')}
${spot(617, 1038, 280, 45, 'https://wa.me/' + EREN, 'تواصل عبر واتساب مع Eren Yeager')}
${spot(634, 1093, 246, 31, 'https://wa.me/' + EREN, 'رقم Eren Yeager', '+962 7 9616 3926', 'num')}
${spot(423, 1310, 224, 41, 'https://wa.me/' + EREN, 'إرسال الشكوى')}
${spot(743, 1311, 199, 41, CHANNEL, 'الانتقال إلى القناة')}
</main>
<a id="back" href="/"><span><b>»</b>رجوع لصفحة التنصيب<b>«</b></span></a>
</body></html>`;

const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };

// ترجع true إذا عالجت الطلب
export function handleWebsite(req, res, mainNumber, bankData) {
    const url = new URL(req.url, 'http://x');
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
    if (req.method === 'GET' && url.pathname === '/developers') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(DEV_PAGE);
        return true;
    }
    if (url.pathname === '/developers.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=86400' });
        res.end(readFileSync(['./developers.webp', './developers%20(2).webp'].map((f) => new URL(f, import.meta.url)).find((f) => existsSync(f))));
        return true;
    }
    if (url.pathname === '/bg.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=86400' });
        // يقبل الملف باسم site.webp أو «site (1).webp»
        const bg = ['./site.webp', './site%20(1).webp'].map((f) => new URL(f, import.meta.url)).find((f) => existsSync(f));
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

