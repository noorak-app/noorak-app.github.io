// Noor'k notifications: a small Cloudflare Worker.
// It holds one secret, VAPID, set in the Cloudflare dashboard. Never put its value in this file or in the repository.
// CARDS, a D1 database, holds notifications for scheduled cards; a cron trigger (* * * * *) sends them every minute.
// It reads Firestore with the sender's own sign-in, so the Firestore rules decide who may notify whom.
const SITE = 'https://noorak-app.github.io';
const DB = 'https://firestore.googleapis.com/v1/projects/noor-k-b87db/databases/(default)/documents';
const HOSTS = /^(fcm\.googleapis\.com|web\.push\.apple\.com|[\w-]+\.push\.apple\.com|updates\.push\.services\.mozilla\.com|[\w.-]+\.notify\.windows\.com)$/;
const enc = new TextEncoder();
const b64 = b => btoa(String.fromCharCode(...new Uint8Array(b))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const un = t => Uint8Array.from(atob(t.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const cat = (...a) => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const EC = { name: 'ECDSA', namedCurve: 'P-256' }, DH = { name: 'ECDH', namedCurve: 'P-256' };

// The secret is "private.public"
const pub = v => v.split('.')[1];
async function signKey(v) {
  const [d, p] = v.split('.'), q = un(p);
  return crypto.subtle.importKey('jwk', { kty: 'EC', crv: 'P-256', d, x: b64(q.slice(1, 33)), y: b64(q.slice(33)) }, EC, false, ['sign']);
}
async function vapid(endpoint, v) {
  const part = o => b64(enc.encode(JSON.stringify(o)));
  const t = part({ typ: 'JWT', alg: 'ES256' }) + '.' + part({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 43200, sub: 'mailto:nooraknoorakapp@gmail.com' });
  const s = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, await signKey(v), enc.encode(t));
  return `vapid t=${t}.${b64(s)}, k=${pub(v)}`;
}
// Web Push message encryption (RFC 8291, aes128gcm)
async function seal(text, p256dh, auth) {
  const them = un(p256dh), me = await crypto.subtle.generateKey(DH, true, ['deriveBits']);
  const mine = new Uint8Array(await crypto.subtle.exportKey('raw', me.publicKey));
  const shared = await crypto.subtle.deriveBits({ name: 'ECDH', public: await crypto.subtle.importKey('raw', them, DH, false, []) }, me.privateKey, 256);
  const hk = async (salt, key, info, n) => new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, await crypto.subtle.importKey('raw', key, 'HKDF', false, ['deriveBits']), n * 8));
  const ikm = await hk(un(auth), shared, cat(enc.encode('WebPush: info\0'), them, mine), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const key = await hk(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16), nonce = await hk(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);
  const body = await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, await crypto.subtle.importKey('raw', key, 'AES-GCM', false, ['encrypt']), cat(enc.encode(text), new Uint8Array([2])));
  return cat(salt, new Uint8Array([0, 0, 16, 0, mine.length]), mine, new Uint8Array(body));
}
async function setup() {
  const k = await crypto.subtle.generateKey(EC, true, ['sign', 'verify']);
  const v = (await crypto.subtle.exportKey('jwk', k.privateKey)).d + '.' + b64(await crypto.subtle.exportKey('raw', k.publicKey));
  return new Response(`<!DOCTYPE html><html lang="ar" dir="rtl"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Noor’k</title>
<body style="font:18px/1.8 Tahoma,sans-serif;max-width:560px;margin:30px auto;padding:0 20px"><h1>فاضل خطوة واحدة</h1>
<p>انسخ المفتاح ده، وحطه في Cloudflare كـ <b>Secret</b> اسمه <b dir="ltr">VAPID</b>. ده مفتاح سري: ما تبعتهوش لحد، ولا في الشات.</p>
<textarea id="k" readonly dir="ltr" rows="4" style="width:100%;font:15px monospace">${v}</textarea>
<p><button style="font:inherit;padding:10px 24px" onclick="navigator.clipboard.writeText(document.getElementById('k').value).then(()=>this.textContent='اتنسخ')">انسخ</button></p></body></html>`,
    { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store', 'X-Frame-Options': 'DENY' } });
}

// Sends one notification to one device; returns the push service's status, 0 if it could not be sent
async function push1(f, data, env) {
  try {
    const u = new URL(f.e);
    if (u.protocol !== 'https:' || u.port || !HOSTS.test(u.hostname)) return 0;
    const r = await fetch(f.e, { method: 'POST', redirect: 'manual', headers: { TTL: '259200', Urgency: 'high', 'Content-Encoding': 'aes128gcm', 'Content-Type': 'application/octet-stream', Authorization: await vapid(f.e, env.VAPID) }, body: await seal(JSON.stringify({ ...data, l: f.l }), f.p, f.a) });
    return r.status;
  } catch (x) { return 0; }
}
// Sends to all of a person's devices; returns how many were accepted
const push = async (subs, data, env) => (await Promise.all(subs.map(f => push1(f, data, env)))).filter(c => c >= 200 && c < 300).length;

// Makes the table the first time it is needed
const table = async env => { await env.CARDS.batch(['CREATE TABLE IF NOT EXISTS later (id TEXT PRIMARY KEY, at INTEGER, v TEXT)', 'CREATE INDEX IF NOT EXISTS due ON later (at)', 'CREATE TABLE IF NOT EXISTS subs (id TEXT PRIMARY KEY, who TEXT, news INTEGER, v TEXT)', 'CREATE INDEX IF NOT EXISTS old ON subs (news)', 'CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT)', 'CREATE TABLE IF NOT EXISTS daily (id TEXT PRIMARY KEY, who TEXT, next INTEGER, slot INTEGER, v TEXT)', 'CREATE INDEX IF NOT EXISTS soon ON daily (next)'].map(q => env.CARDS.prepare(q))); };

// A device joins or leaves the list for update news. Firestore checks the sign-in: only the person themselves can read these documents
async function news({ on, did, id }, from, auth, env, say) {
  if (!env.CARDS) return say('off', 503);
  if ((on || did !== undefined) && !/^[A-Za-z0-9]{22}$/.test(did)) return say('bad request', 400);
  const r = await fetch(DB + (on ? `/p/${from}/d/${did}` : `/k/${from}`), { headers: { Authorization: auth } });
  if (!r.ok) return say('not signed in', 403);
  await table(env);
  if (!on) {
    await (did ? env.CARDS.prepare('DELETE FROM subs WHERE id = ?').bind(`${from}|${did}`).run() : env.CARDS.batch(['subs', 'daily'].map(q => env.CARDS.prepare(`DELETE FROM ${q} WHERE who = ?`).bind(from))));
    return say('left');
  }
  const f = (await r.json()).fields, v = JSON.stringify({ e: f.e.stringValue, p: f.p.stringValue, a: f.a.stringValue, l: f.l?.stringValue });
  await env.CARDS.prepare('INSERT OR REPLACE INTO subs (id, who, news, v) VALUES (?, ?, ?, ?)').bind(`${from}|${did}`, from, Number.isInteger(id) ? id : 0, v).run();
  return say('joined');
}
// Three kind messages a day. The words are prepared on the phone; this server keeps only the times and the time zone
function nextSlot(now, tz, t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat('en-GB', { timeZone: tz, hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(now).map(x => [x.type, Number(x.value)]));
  const m = p.hour * 60 + p.minute, wait = t.map(x => (x - m + 1440) % 1440 || 1440), slot = wait.indexOf(Math.min(...wait));
  return { slot, next: Math.floor(now / 6e4) * 6e4 + wait[slot] * 6e4 };
}
async function daily({ on, did, tz, t }, from, auth, env, say) {
  if (!env.CARDS) return say('off', 503);
  if (!/^[A-Za-z0-9]{22}$/.test(did)) return say('bad request', 400);
  if (on) {
    try { new Intl.DateTimeFormat('en-GB', { timeZone: tz }); } catch (e) { return say('bad request', 400); }
    if (typeof tz !== 'string' || !Array.isArray(t) || t.length !== 3 || !t.every(x => Number.isInteger(x) && x >= 0 && x < 1440)) return say('bad request', 400);
  }
  // Only the person themselves can read these documents, so this proves who is asking
  const r = await fetch(DB + (on ? `/p/${from}/d/${did}` : `/k/${from}`), { headers: { Authorization: auth } });
  if (!r.ok) return say('not signed in', 403);
  await table(env);
  const id = `${from}|${did}`;
  if (!on) { await env.CARDS.prepare('DELETE FROM daily WHERE id = ?').bind(id).run(); return say('daily off'); }
  const f = (await r.json()).fields, { next, slot } = nextSlot(Date.now(), tz, t);
  await env.CARDS.prepare('INSERT OR REPLACE INTO daily (id, who, next, slot, v) VALUES (?, ?, ?, ?, ?)').bind(id, from, next, slot, JSON.stringify({ e: f.e.stringValue, p: f.p.stringValue, a: f.a.stringValue, l: f.l?.stringValue, tz, t })).run();
  return say('daily on');
}
// Up to 20 a minute. The next time is saved before sending, so nobody gets the same message twice. More than two hours late: skip it
async function sayDaily(env, now) {
  const { results } = await env.CARDS.prepare('SELECT id, next, slot, v FROM daily WHERE next <= ? ORDER BY next LIMIT 20').bind(now + 5000).all();
  if (!results.length) return;
  const rows = results.map(x => ({ ...x, f: JSON.parse(x.v) }));
  await env.CARDS.batch(rows.map(x => { const n = nextSlot(now + 6e4, x.f.tz, x.f.t); return env.CARDS.prepare('UPDATE daily SET next = ?, slot = ? WHERE id = ?').bind(n.next, n.slot, x.id); }));
  await Promise.all(rows.filter(x => now - x.next < 72e5).map(async x => {
    const c = await push1(x.f, { k: 'd', s: x.slot }, env);
    if (c === 404 || c === 410) await env.CARDS.prepare('DELETE FROM daily WHERE id = ?').bind(x.id).run();
  }));
}
// When news.json on the site gets a new id, tell each device once: 15 a minute, and only between 11 am and 9 pm in Cairo
async function tell(env, when) {
  const hour = Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', hour: '2-digit', hourCycle: 'h23' }).format(when));
  // New Year's Eve: until midnight
  const eve = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Cairo', day: '2-digit', month: '2-digit' }).format(when) === '31/12';
  if (hour < 11 || hour > (eve ? 23 : 20)) return;
  const db = env.CARDS;
  if (new Date(when).getUTCMinutes() % 5 === 0) {
    const r = await fetch(SITE + '/news.json?t=' + when);
    const n = r.ok && await r.json();
    if (n && Number.isInteger(n.id) && n.ar?.push && n.en?.push) await db.prepare("INSERT OR REPLACE INTO meta (k, v) VALUES ('news', ?)").bind(JSON.stringify({ id: n.id, ar: n.ar.push, en: n.en.push })).run();
  }
  const m = (await db.prepare("SELECT v FROM meta WHERE k = 'news'").all()).results[0];
  if (!m) return;
  const n = JSON.parse(m.v);
  const { results } = await db.prepare('UPDATE subs SET news = ?1 WHERE id IN (SELECT id FROM subs WHERE news < ?1 LIMIT 15) RETURNING id, v').bind(n.id).all();
  await Promise.all(results.map(async ({ id, v }) => {
    const f = JSON.parse(v), c = await push1(f, { k: 'n', t: f.l === 'en' ? n.en : n.ar }, env);
    if (c === 404 || c === 410) await db.prepare('DELETE FROM subs WHERE id = ?').bind(id).run();
  }));
}

export default {
  async fetch(req, env) {
    const path = new URL(req.url).pathname, H = { 'Access-Control-Allow-Origin': SITE, 'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Allow-Methods': 'GET, POST', 'Cache-Control': 'no-store' };
    const say = (t, status = 200) => new Response(t, { status, headers: { ...H, 'Content-Type': 'text/plain; charset=utf-8' } });
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: H });
    if (!env.VAPID) return path === '/' ? setup() : say('not ready', 503);
    if (path === '/key') return say(pub(env.VAPID));
    if (!['/send', '/later', '/news', '/daily'].includes(path) || req.method !== 'POST') return say('Noor’k notifications: ready\nScheduled cards: ' + (env.CARDS ? 'ready, every minute' : 'off') + '\nUpdate news: ' + (env.CARDS ? 'ready' : 'off') + '\nDaily messages: ' + (env.CARDS ? 'ready' : 'off'));
    let b, from;
    const auth = req.headers.get('Authorization') || '';
    try {
      b = await req.json();
      from = JSON.parse(atob(auth.slice(7).split('.')[1].replace(/-/g, '+').replace(/_/g, '/'))).sub;
    } catch (e) { return say('bad request', 400); }
    if (typeof from !== 'string' || !/^[A-Za-z0-9]{1,128}$/.test(from)) return say('bad request', 400);
    if (path === '/news') return news(b || {}, from, auth, env, say);
    if (path === '/daily') return daily(b || {}, from, auth, env, say);
    const later = path === '/later', { to, k, id, at, x } = b || {}, now = Date.now();
    if (![to, from].every(v => typeof v === 'string' && /^[A-Za-z0-9]{1,128}$/.test(v))) return say('bad request', 400);
    if (later ? !/^[A-Za-z0-9]{22}$/.test(id) || !Number.isInteger(at) || at < now - 864e5 || at > now + 32e9 : !['c', 'r'].includes(k)) return say('bad request', 400);
    if (later && !env.CARDS) return say('off', 503);
    // Firestore checks the sign-in itself; without a connection both reads are refused
    const read = p => fetch(DB + p, { headers: { Authorization: auth } });
    // The sender is part of the key, so no one can cancel someone else's
    const key = `${from}|${id}`;
    if (later && x) {
      // Their own invite key can only be read with a valid sign-in, so this proves who is asking
      if (!(await read(`/k/${from}`)).ok) return say('not signed in', 403);
      await table(env);
      await env.CARDS.prepare('DELETE FROM later WHERE id = ?').bind(key).run();
      return say('cancelled');
    }
    const link = await read(`/f/${to}/w/${from}`);
    if (!link.ok) return say('not connected', 403);
    const n = (await link.json()).fields?.n?.stringValue || '';
    const list = await read(`/p/${to}/d?pageSize=10`);
    if (!list.ok) return say('not connected', 403);
    const subs = ((await list.json()).documents || []).map(({ fields: f }) => ({ e: f.e.stringValue, p: f.p.stringValue, a: f.a.stringValue, l: f.l?.stringValue }));
    if (!later) return say(String(await push(subs, { k, n }, env)));
    if (subs.length) {
      await table(env);
      await env.CARDS.prepare('INSERT OR REPLACE INTO later (id, at, v) VALUES (?, ?, ?)').bind(key, at, JSON.stringify({ n, subs })).run();
    }
    return say('scheduled');
  },
  // Every minute: take what is due, oldest first, and send it
  async scheduled(event, env) {
    if (!env.CARDS || !env.VAPID) return;
    await table(env);
    const { results } = await env.CARDS.prepare('DELETE FROM later WHERE id IN (SELECT id FROM later WHERE at <= ? ORDER BY at LIMIT 15) RETURNING v').bind(Date.now() + 5000).all();
    for (const { v } of results) {
      const { n, subs } = JSON.parse(v);
      await push(subs, { k: 'c', n }, env);
    }
    if (results.length) return;
    await sayDaily(env, Date.now());
    await tell(env, Date.now());
  }
};
