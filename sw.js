// غيّر الرقم لما ملف غير index.html يتغيّر
const C='noorak-v8',FILES=["./", "manifest.webmanifest", "fonts/fonts.css", "fonts/lalezar-arabic-400-normal.woff2", "fonts/lalezar-latin-400-normal.woff2", "fonts/tajawal-arabic-400-normal.woff2", "fonts/tajawal-arabic-500-normal.woff2", "fonts/tajawal-arabic-700-normal.woff2", "fonts/tajawal-latin-400-normal.woff2", "fonts/tajawal-latin-500-normal.woff2", "fonts/tajawal-latin-700-normal.woff2", "icons/bloom-192.png", "icons/bloom-512.png", "icons/bloom-apple.png"];
self.addEventListener('install',e=>e.waitUntil(caches.open(C).then(c=>c.addAll(FILES.map(f=>new Request(f,{cache:'reload'})))).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x.startsWith('noorak-')&&x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const q=e.request;if(q.method!=='GET'||new URL(q.url).origin!==location.origin||q.url.includes('version.txt')||/\/(c|terms)\//.test(new URL(q.url).pathname))return;
 // الصفحة: النت الأول عشان التحديثات توصل، ولو مفيش نت النسخة المحفوظة
 if(q.mode==='navigate')e.respondWith((async()=>{const c=await caches.open(C);try{const r=await fetch(q.url,{cache:'no-cache',signal:AbortSignal.timeout(6000)});if(r.ok)await c.put('./',r.clone());return r}catch(x){return await c.match('./')||Response.error()}})());
 else e.respondWith(caches.open(C).then(c=>c.match(q)).then(r=>r||fetch(q)))});
// التنبيهات: الاسم بس، من غير كلام الكارت
self.addEventListener('push',e=>{let d={};try{d=e.data.json()}catch(x){}const n=String(d.n||'').slice(0,30),en=d.l==='en',r=d.k==='r',b=r?(en?(n||'Someone')+' reacted to your card':(n||'حد')+' عمل رياكت على كارتك'):en?'You got a card'+(n?' from '+n:''):'وصلك كارت'+(n?' من '+n:'');
 e.waitUntil(Promise.all([self.registration.showNotification('Noor’k',{body:b,icon:'icons/bloom-192.png',lang:en?'en':'ar',dir:en?'ltr':'rtl',data:r?'#athar':'#in'}),self.clients.matchAll({type:'window'}).then(l=>l.forEach(c=>c.postMessage('net')))]))});
self.addEventListener('notificationclick',e=>{e.notification.close();const h=e.notification.data;e.waitUntil(self.clients.matchAll({type:'window'}).then(async l=>{if(l[0]){await l[0].focus().catch(()=>{});l[0].postMessage(h)}else await self.clients.openWindow('./'+h)}))});
