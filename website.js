// موقع التنصيب: يعمل على نفس سيرفر البوت
import { randomUUID } from 'crypto';
import { readFileSync } from 'fs';
import { webStats, webInstall } from './subbot.js';

const hits = new Map();   // حد المحاولات لكل زائر
const jobs = new Map();   // رمز سري -> حالة الربط

const C = 'AF93 AL355 DZ213 AD376 AO244 AG1268 AR54 AM374 AU61 AT43 AZ994 BS1242 BH973 BD880 BB1246 BY375 BE32 BZ501 BJ229 BT975 BO591 BA387 BW267 BR55 BN673 BG359 BF226 BI257 KH855 CM237 CA1 CV238 CF236 TD235 CL56 CN86 CO57 KM269 CG242 CD243 CR506 CI225 HR385 CU53 CY357 CZ420 DK45 DJ253 DM1767 DO1809 EC593 EG20 SV503 GQ240 ER291 EE372 SZ268 ET251 FJ679 FI358 FR33 GA241 GM220 GE995 DE49 GH233 GR30 GD1473 GT502 GN224 GW245 GY592 HT509 HN504 HK852 HU36 IS354 IN91 ID62 IR98 IQ964 IE353 IT39 JM1876 JP81 JO962 KZ7 KE254 KI686 KW965 KG996 LA856 LV371 LB961 LS266 LR231 LY218 LI423 LT370 LU352 MO853 MG261 MW265 MY60 MV960 ML223 MT356 MH692 MR222 MU230 MX52 FM691 MD373 MC377 MN976 ME382 MA212 MZ258 MM95 NA264 NR674 NP977 NL31 NZ64 NI505 NE227 NG234 KP850 MK389 NO47 OM968 PK92 PW680 PS970 PA507 PG675 PY595 PE51 PH63 PL48 PT351 PR1787 QA974 RO40 RU7 RW250 KN1869 LC1758 VC1784 WS685 SM378 ST239 SA966 SN221 RS381 SC248 SL232 SG65 SK421 SI386 SB677 SO252 ZA27 KR82 SS211 ES34 LK94 SD249 SR597 SE46 CH41 SY963 TW886 TJ992 TZ255 TH66 TL670 TG228 TO676 TT1868 TN216 TR90 TM993 TV688 UG256 UA380 AE971 GB44 US1 UY598 UZ998 VU678 VA379 VE58 VN84 YE967 ZM260 ZW263';

const PAGE = `<!doctype html><html lang="ar" dir="rtl"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>Eren Bot | تنصيب</title>
<link href="https://fonts.googleapis.com/css2?family=Tajawal:wght@500;700&display=swap" rel="stylesheet">
<style>
*{box-sizing:border-box}:root{color-scheme:dark}body{margin:0;background:#06020f;color:#f1e6ff;font-family:Tajawal,sans-serif;text-align:center}
main{max-width:500px;margin:auto}#art{position:relative;container-type:inline-size}#art>img{display:block;width:100%}
#art>.o,#art>button{position:absolute;margin:0;border:0;padding:0;font:inherit;color:inherit}
.o{display:flex;flex-direction:column;justify-content:center;align-items:center}
.hi{background:#04010d;font-size:3.1cqw;line-height:1.6}.n{font-size:6.4cqw;font-weight:700;background:#11051e}
select.o{background:#0b0316;font-size:3.5cqw!important;direction:rtl}input.o{background:#0d0517;font-size:3.8cqw!important;text-align:left;outline-color:#a34dff}
#go{background:transparent;cursor:pointer;border-radius:4cqw!important}#go:disabled{background:#0009}button:focus-visible{outline:2px solid #c78bff}
section{padding:0 18px 30px;line-height:1.9}#code{direction:ltr;display:flex;gap:5px;justify-content:center}
#code span{width:36px;line-height:46px;border-radius:8px;border:2px solid #a34dff;background:#1a0833;font-size:20px;font-weight:700}
#copy{font:inherit;color:#fff;background:#5b1fa6;border:1px solid #c78bff;border-radius:10px;padding:10px 30px;margin-top:14px}
ol{text-align:right}[hidden]{display:none!important}
</style></head><body><main><div id="art">
<img src="/bg.webp" alt="Eren Bot: بوابتك إلى عالم من الخدمات. يمكنك إنهاء الربط من الأجهزة المرتبطة، ولا تشارك رمز التفعيل.">
<div class="o hi" style="left:23.18%;top:9.54%;width:53.75%;height:5.34%"><b>أهلاً بك في Eren Bot</b><span>نصّب البوت على رقمك بخطوات بسيطة</span></div>
<b class="o n" id="free" style="left:14.99%;top:41.86%;width:10.99%;height:3.69%">-</b>
<b class="o n" id="installed" style="left:44.96%;top:41.86%;width:9.99%;height:3.69%">-</b>
<b class="o n" id="max" style="left:74.13%;top:41.86%;width:11.59%;height:3.69%">-</b>
<select class="o" id="cc" aria-label="الدولة" style="left:16.98%;top:53.56%;width:73.43%;height:3.82%"></select>
<input class="o" id="num" type="tel" inputmode="numeric" dir="ltr" placeholder="7XXXXXXXX" aria-label="رقمك بدون رمز الدولة" style="left:11.49%;top:62.15%;width:73.43%;height:4.01%">
<button id="go" aria-label="احصل على رمز التفعيل" style="left:14.99%;top:85.75%;width:70.43%;height:6.17%"></button>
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

const json = (res, status, data) => { res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' }); res.end(JSON.stringify(data)); };

// ترجع true إذا عالجت الطلب
export function handleWebsite(req, res, mainNumber) {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'GET' && url.pathname === '/') {
        res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PAGE);
        return true;
    }
    if (url.pathname === '/bg.webp') {
        res.writeHead(200, { 'Content-Type': 'image/webp', 'Cache-Control': 'max-age=86400' });
        res.end(readFileSync(new URL('./site.webp', import.meta.url)));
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
        const recent = (hits.get(ip) || []).filter((t) => Date.now() - t < 10 * 60 * 1000);
        if (recent.length >= 3) return json(res, 429, { error: 'محاولات كثيرة، انتظر 10 دقائق.' });
        hits.set(ip, [...recent, Date.now()]);
        const id = randomUUID();
        jobs.set(id, 'waiting');
        setTimeout(() => jobs.delete(id), 10 * 60 * 1000).unref();
        try { json(res, 200, { id, code: await webInstall(number, (s) => jobs.set(id, s)) }); }
        catch (e) { json(res, 400, { error: e.message }); }
    });
    return true;
}

