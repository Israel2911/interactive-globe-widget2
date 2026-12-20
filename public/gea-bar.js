/* GEA clock and rate bar. Add to the globe page with: <script src="gea-bar.js" defer></script>
   It sits bottom-left, opens on tap, and keeps its styles and ids separate from the page. */
(()=>{
if(document.getElementById('gea-bar'))return;
const host=document.createElement('div');host.id='gea-bar';
const root=host.attachShadow({mode:'open'});
root.innerHTML=`<style>
.gw{--bg:#fff;--ink:#101418;--mut:#55606c;--line:#dfe3e7;--day:#ffd84a;--night:#101418;color-scheme:light;position:fixed;left:max(16px,env(safe-area-inset-left,0px));bottom:calc(16px + env(safe-area-inset-bottom,0px));z-index:60;width:min(300px,calc(100vw - 32px));color:var(--ink);font:14px/1.4 Manrope,system-ui,sans-serif;font-variant-numeric:tabular-nums}
.gw *{box-sizing:border-box;min-width:0}.gw [hidden]{display:none!important}
.gw .bar{display:flex;width:max-content;max-width:100%;background:var(--bg);border-radius:8px;box-shadow:0 2px 10px #10141833}
.gw button{display:flex;align-items:center;gap:8px;height:44px;padding:0 12px;border:0;border-radius:8px;background:none;color:inherit;font:600 13px Manrope,system-ui,sans-serif;white-space:nowrap;cursor:pointer}
.gw button[aria-expanded=true]{background:var(--day);color:#101418}
.gw :focus-visible{outline:3px solid #1769aa;outline-offset:1px}
.gw circle{stroke:#101418;stroke-width:3}.gw svg{display:block;width:22px;height:22px;flex:none}
.gw .pan{background:var(--bg);border-radius:8px;box-shadow:0 2px 10px #10141833;padding:12px 14px;margin-bottom:8px;max-height:calc(100vh - 110px);overflow-y:auto}
.gw ul{list-style:none;margin:0;padding:0}.gw li{display:flex;align-items:center;gap:10px;padding:5px 0}.gw li b{flex:1;font-weight:600}.gw li span{color:var(--mut)}
.gw .in{display:flex;gap:8px;margin-bottom:6px}.gw label{flex:1;font-size:13px;color:var(--mut)}
.gw input,.gw select{display:block;width:100%;height:44px;margin-top:2px;padding:0 8px;font:600 16px Manrope,system-ui,sans-serif;color:var(--ink);background:var(--bg);border:1px solid var(--mut);border-radius:6px}
.gw table{width:100%;border-collapse:collapse;font-size:14px}.gw td{padding:5px 0;border-bottom:1px solid var(--line)}.gw td:last-child{text-align:right;font-weight:700}
.gw p{margin:8px 0 0;color:var(--mut);font-size:13px}
</style>
<div class="gw">
<div class="pan" id="p-time" hidden><ul id="clocks" aria-label="Time around the world"></ul></div>
<div class="pan" id="p-rate" hidden><div class="in"><label>Amount<input id="amt" type="number" inputmode="decimal" min="0" step="any" value="10"></label><label>From<select id="cur"></select></label></div>
<table><tbody id="rates"></tbody></table><p id="note"></p><p>A guide only. Your bank sets its own rate.</p></div>
<div class="bar"><button type="button" id="b-time" aria-expanded="false" aria-controls="p-time" title="World time"><i></i><span>World time</span></button><button type="button" id="b-rate" aria-expanded="false" aria-controls="p-rate" title="Exchange rates"><span>Rates</span></button></div>
</div>`;
document.body.append(host);
/* Daily job can place rates.json beside this file: {"date":"YYYY-MM-DD","source":"...","usd":{"INR":92.3,...}} */
let R={date:'2026-12-17',source:'Twelve Data',usd:{USD:1,INR:92.3011,LKR:333.3912,MYR:4.18217,THB:34.04583,CAD:1.44406,PHP:64.14943,VND:26187.99709}};
const NAME={USD:'US dollar',INR:'Indian rupee',LKR:'Sri Lankan rupee',MYR:'Malaysian ringgit',THB:'Thai baht',CAD:'Canadian dollar',PHP:'Philippine peso',VND:'Vietnamese dong'};
/* British Columbia stays on UTC-7 all year. A fixed zone keeps older browsers right. */
const CITY=[['Burnaby','Etc/GMT+7'],['New York','America/New_York'],['Toronto','America/Toronto'],['London','Europe/London'],['Chennai','Asia/Kolkata'],['Colombo','Asia/Colombo'],['Bangkok','Asia/Bangkok'],['Beijing','Asia/Shanghai'],['Cyberjaya','Asia/Kuala_Lumpur'],['Manila','Asia/Manila']];
const HOME=6; /* the city shown on the closed bar: Cyberjaya */
const $=i=>root.getElementById(i);
$('clocks').innerHTML=CITY.map(([n])=>`<li><svg viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="48"/><g stroke-width="3">${[0,3,6,9].map(h=>`<line x1="50" y1="8" x2="50" y2="15" transform="rotate(${h*30} 50 50)"/>`).join('')}</g><line x1="50" y1="50" x2="50" y2="27" stroke-width="6" stroke-linecap="round"/><line x1="50" y1="50" x2="50" y2="15" stroke-width="3.5" stroke-linecap="round"/></svg><b>${n}</b><span></span></li>`).join('');
const li=[...$('clocks').children],face=$('b-time').querySelector('i');face.innerHTML=li[0].querySelector('svg').outerHTML;
const tick=()=>{const now=new Date();[...CITY,CITY[HOME]].forEach(([n,z],i)=>{
 const p=Object.fromEntries(new Intl.DateTimeFormat('en-GB',{timeZone:z,hour:'2-digit',minute:'2-digit',weekday:'short',hourCycle:'h23'}).formatToParts(now).map(x=>[x.type,x.value]));
 const h=+p.hour,m=+p.minute,day=h>=6&&h<18,o=li[i],s=(o||face).querySelector('svg'),c=day?'#101418':'#fff';
 s.querySelector('circle').style.fill=day?'var(--day)':'var(--night)';s.querySelectorAll('line').forEach(l=>l.style.stroke=c);
 const k=s.querySelectorAll(':scope>line');k[0].setAttribute('transform',`rotate(${h%12*30+m/2} 50 50)`);k[1].setAttribute('transform',`rotate(${m*6} 50 50)`);
 (o?o.querySelector('span'):$('b-time').querySelector('span')).textContent=(o?'':n+' ')+`${h%12||12}:${p.minute} ${h<12?'am':'pm'}${o?', '+p.weekday:''}`;});};
$('cur').innerHTML=Object.keys(NAME).map(c=>`<option value="${c}">${c}</option>`).join('');
const money=v=>v.toLocaleString('en-US',v>=1000?{maximumFractionDigits:0}:{minimumFractionDigits:2,maximumFractionDigits:2});
const calc=()=>{const a=Math.max(0,+$('amt').value||0),f=$('cur').value;
 $('rates').replaceChildren(...Object.keys(NAME).filter(c=>c!==f&&R.usd[c]).map(c=>{const tr=document.createElement('tr'),v=a/R.usd[f]*R.usd[c];
  for(const x of [NAME[c],c+' '+money(v)]){const td=document.createElement('td');td.textContent=x;tr.append(td);}return tr;}));
 $('b-rate').querySelector('span').textContent='US$1 = \u20B9'+money(R.usd.INR);
 $('note').textContent=`Rates from ${R.source}, ${new Date(R.date+'T00:00:00Z').toLocaleDateString('en-GB',{day:'numeric',month:'long',year:'numeric',timeZone:'UTC'})}.`;};
$('amt').addEventListener('input',calc);$('cur').addEventListener('change',calc);
const B=[['b-time','p-time'],['b-rate','p-rate']];
const open=k=>{B.forEach(([b,p])=>{$(p).hidden=p!==k;$(b).setAttribute('aria-expanded',p===k);});place();};
B.forEach(([b,p])=>$(b).addEventListener('click',()=>open($(p).hidden?p:null)));
document.addEventListener('keydown',e=>{if(e.key==='Escape'){const x=B.find(([,p])=>!$(p).hidden);if(x){open(null);$(x[0]).focus();}}});
document.addEventListener('pointerdown',e=>{if(e.target!==host)open(null);});
/* Sit above the globe's own controls (arrows, zoom, buttons, footer) wherever they are at this screen size. */
const gw=root.querySelector('.gw'),pans=[$('p-time'),$('p-rate')];
const place=()=>{const L=gw.getBoundingClientRect().left,W=root.querySelector('.bar').getBoundingClientRect().width;let lim=innerHeight;
 document.querySelectorAll('.left-controls-stack,.control-buttons,.action-bar,.footer-ui-bar,#flow-ticker').forEach(e=>{const b=e.getBoundingClientRect(),c=getComputedStyle(e);
  if(c.display!=='none'&&c.visibility!=='hidden'&&!e.closest('[hidden]')&&b.width&&b.height&&b.left<L+W&&b.right>L&&b.top<lim)lim=b.top;});
 let top=0;document.querySelectorAll('.header-ui-bar,#floatingScrollBtn').forEach(e=>{const b=e.getBoundingClientRect(),c=getComputedStyle(e);
  if(c.display!=='none'&&c.visibility!=='hidden'&&b.width&&b.left<L+W&&b.right>L&&b.bottom<lim&&b.bottom>top)top=b.bottom;});
 gw.style.bottom=(innerHeight-lim+8)+'px';
 /* Keep the stock cards above the clock bar (tablets): cap their height and let them scroll. */
 {const m=document.querySelector('.movers');if(m&&getComputedStyle(m).display!=='none'){const bt=gw.getBoundingClientRect().bottom-root.querySelector('.bar').getBoundingClientRect().height,mt=m.getBoundingClientRect().top;m.style.maxHeight=Math.max(120,bt-mt-12)+'px';}}
 /* When the stock cards are showing on the left, open the panels beside them (to the right of the bar) so the cards stay visible. */
 const mv=document.querySelector('.movers'),mb=mv&&mv.getBoundingClientRect(),side=mb&&mb.width&&getComputedStyle(mv).display!=='none'&&mb.right>L;
 if(side){const x=Math.max(W,mb.right-L)+12,gb=gw.getBoundingClientRect();let ht=0;document.querySelectorAll('.header-ui-bar,#floatingScrollBtn').forEach(e=>{const b=e.getBoundingClientRect();if(b.width&&getComputedStyle(e).display!=='none'&&b.left<L+x+300&&b.right>L+x&&b.bottom<gb.bottom&&b.bottom>ht)ht=b.bottom;});
  pans.forEach(p=>Object.assign(p.style,{position:'absolute',left:x+'px',bottom:'0',width:'300px',marginBottom:'0',maxHeight:Math.max(160,gb.bottom-ht-12)+'px'}));}
 else pans.forEach(p=>Object.assign(p.style,{position:'',left:'',bottom:'',width:'',marginBottom:'',maxHeight:Math.max(120,lim-8-44-8-top-8)+'px'}));};
addEventListener('resize',place);
tick();calc();place();setInterval(()=>{tick();place();},1000);
fetch('rates.json').then(r=>r.ok?r.json():null).then(j=>{if(j&&j.date&&j.usd&&j.usd.USD===1&&Object.keys(NAME).every(c=>j.usd[c]>0)){R=j;calc();}}).catch(()=>{});
})();
