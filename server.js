// رفيق: خادم بلا أي مكتبات خارجية. التشغيل: node server.js
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { randomBytes, scrypt as _s, timingSafeEqual, createHash } from 'node:crypto';
import { promisify } from 'node:util';
import { join, extname, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { all, get, run, setting, setSetting } from './lib/db.js';
import * as llm from './lib/llm.js';
import { jobs, start, halt, warm, SKILLS } from './lib/agent.js';
import { features } from './lib/tools.js';
import { index } from './lib/rag.js';

const scrypt = promisify(_s), PUB = join(fileURLToPath(new URL('.', import.meta.url)), 'public');
const PORT = +(process.env.PORT || 3000), HOST = process.env.HOST || '127.0.0.1', SECURE = /^https:/.test(process.env.PUBLIC_URL || '');
const SETUP = process.env.SETUP_CODE || randomBytes(4).toString('hex');
const sha = s => createHash('sha256').update(s).digest('hex'), now = () => Date.now();
class Http extends Error { constructor(s, m) { super(m); this.status = s; } }
const need = (c, s, m) => { if (!c) throw new Http(s, m); };

/* ---------- الحسابات ---------- */
const hash = async p => { const s = randomBytes(16); return s.toString('hex') + ':' + (await scrypt(p, s, 64)).toString('hex'); };
const check = async (p, h) => { const [s, k] = h.split(':'); return timingSafeEqual(await scrypt(p, Buffer.from(s, 'hex'), 64), Buffer.from(k, 'hex')); };
const DUMMY = await hash(randomBytes(12).toString('hex'));
const cookie = (t, age) => `rafiq=${t}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${age}${SECURE ? '; Secure' : ''}`;
const login = (res, id) => { const t = randomBytes(32).toString('hex'); run('DELETE FROM sessions WHERE exp<?', now()); run('INSERT INTO sessions VALUES(?,?,?)', sha(t), id, now() + 30 * 864e5); res.setHeader('set-cookie', cookie(t, 30 * 86400)); };
const token = q => /(?:^|;\s*)rafiq=([a-f0-9]{64})/.exec(q.headers.cookie || '')?.[1];
const who = q => { const t = token(q); return t && get('SELECT u.id,u.name,u.admin FROM sessions s JOIN users u ON u.id=s.user WHERE s.token=? AND s.exp>?', sha(t), now()); };
const tries = new Map(); // حد محاولات الدخول
const ip = q => process.env.TRUST_PROXY === '1' ? String(q.headers['x-forwarded-for'] || '').split(',').pop().trim() || q.socket.remoteAddress : q.socket.remoteAddress;
const limit = k => { const t = now(); if (tries.size > 5000) for (const [a, b] of tries) if (b.at < t) tries.delete(a); let e = tries.get(k); if (!e || e.at < t) tries.set(k, e = { n: 0, at: t + 15 * 60e3 }); need(++e.n <= 12, 429, 'محاولات كثيرة. انتظر 15 دقيقة.'); };
const cred = b => { const n = String(b.name || '').trim(), p = String(b.password || ''); need(/^[\p{L}\p{N}_.-]{2,40}$/u.test(n), 400, 'الاسم من حرفين إلى 40 بلا مسافات.'); need(p.length >= 8 && p.length <= 200, 400, 'كلمة المرور 8 أحرف على الأقل.'); return [n, p]; };

/* ---------- أدوات الطلب ---------- */
const body = async (q, max = 30e6) => { need(/^application\/json/.test(q.headers['content-type'] || ''), 415, 'نوع غير مدعوم'); const b = []; let n = 0; for await (const c of q) { n += c.length; need(n <= max, 413, 'الطلب كبير جداً. أرفق ملفات أقل.'); b.push(c); } try { const j = JSON.parse(Buffer.concat(b)); need(j && typeof j === 'object', 400, 'طلب غير صحيح'); return j; } catch (e) { throw e instanceof Http ? e : new Http(400, 'طلب غير صحيح'); } };
const send = (res, o, s = 200) => { res.writeHead(s, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' }); res.end(JSON.stringify(o)); };
const turnOut = t => ({ n: t.n, u: t.u, a: t.a, mode: t.mode, skill: t.skill, files: JSON.parse(t.files), src: JSON.parse(t.src), steps: JSON.parse(t.steps), err: t.err, cut: t.cut, running: t.running });
const mine = (u, id) => { const c = get('SELECT * FROM chats WHERE id=? AND user=?', id, u.id); need(c, 404, 'المحادثة غير موجودة'); return c; };
const pub = c => ({ id: c.id, title: c.title, stopped: c.stopped, next: c.next, summary: c.summary, updated: c.updated });
function stream(q, res, job, u) {
  res.writeHead(200, { 'content-type': 'application/x-ndjson; charset=utf-8', 'cache-control': 'no-store', 'x-accel-buffering': 'no' });
  const w = o => res.write(JSON.stringify(o) + '\n'), ping = setInterval(() => w({ t: 'ping' }), 15000);
  w({ t: 'start', chat: pub(get('SELECT * FROM chats WHERE id=?', job.chat)), n: job.n, text: job.text, src: job.src, steps: job.steps, pad: ' '.repeat(2048) }); // الحشو يمنع الوسيط من حبس أول سطر
  const f = e => { if (e.t === 'state') { const c = get('SELECT * FROM chats WHERE id=?', job.chat); if (c) w({ t: 'state', chat: pub(c) }); } else if (e.t === 'end') { clearInterval(ping); job.subs.delete(f); res.end(); } else w(e); };
  job.subs.add(f); res.on('close', () => { clearInterval(ping); job.subs.delete(f); }); } // إغلاق الهاتف لا يوقف العمل
function charge(u) {
  need([...jobs.values()].filter(j => j.user === u.id).length < 3, 409, 'عندك ثلاثة ردود جارية في محادثات أخرى. أوقف واحداً منها.');
  const max = +setting('daily', 0), day = new Date().toISOString().slice(0, 10); if (!u.admin && max && (get('SELECT n FROM usage WHERE user=? AND day=?', u.id, day)?.n || 0) >= max) throw new Http(429, 'وصلت حد اليوم. جرّب غداً.');
  run('INSERT INTO usage VALUES(?,?,1) ON CONFLICT(user,day) DO UPDATE SET n=n+1', u.id, day); }
const MODES = new Set(['chat', 'web', 'deep', 'math', 'code']), previews = new Map();

/* ---------- المسارات ---------- */
const R = {
  'GET /api/boot': async (q, s) => { const u = who(q); send(s, { setup: !get('SELECT 1 AS x FROM users'), signup: setting('signup') === '1', user: u ? { name: u.name, admin: !!u.admin } : null }); },
  'POST /api/setup': async (q, s) => { limit('s' + ip(q)); const b = await body(q, 1e4); need(!get('SELECT 1 AS x FROM users'), 403, 'تم الإعداد سابقاً.'); need(sha(String(b.code || '').trim()) === sha(SETUP), 403, 'رمز الإعداد غير صحيح. تجده في شاشة الخادم.'); const [n, p] = cred(b), h = await hash(p); need(!get('SELECT 1 AS x FROM users'), 403, 'تم الإعداد سابقاً.'); login(s, run('INSERT INTO users(name,hash,admin,at) VALUES(?,?,1,?)', n, h, now()).lastInsertRowid); send(s, { ok: 1 }); },
  'POST /api/signup': async (q, s) => { need(setting('signup') === '1', 403, 'التسجيل مغلق. اطلب حساباً من المدير.'); limit('s' + ip(q)); const [n, p] = cred(await body(q, 1e4)), h = await hash(p); need(!get('SELECT 1 AS x FROM users WHERE name=?', n), 409, 'الاسم مستعمل.'); login(s, run('INSERT INTO users(name,hash,at) VALUES(?,?,?)', n, h, now()).lastInsertRowid); send(s, { ok: 1 }); },
  'POST /api/login': async (q, s) => { const b = await body(q, 1e4), n = String(b.name || '').trim(); limit('l' + ip(q)); limit('n' + n); const u = get('SELECT * FROM users WHERE name=?', n), ok = await check(String(b.password || '').slice(0, 200), u?.hash || DUMMY); need(u && ok, 401, 'الاسم أو كلمة المرور غير صحيحة.'); tries.delete('n' + n); tries.delete('l' + ip(q)); login(s, u.id); send(s, { ok: 1 }); },
  'POST /api/logout': async (q, s) => { const t = token(q); if (t) run('DELETE FROM sessions WHERE token=?', sha(t)); s.setHeader('set-cookie', cookie('', 0)); send(s, { ok: 1 }); },
  'GET /api/state': async (q, s, u) => { let m = [], brain = ''; try { m = await llm.models(); brain = await llm.pick('chat'); } catch (e) { brain = ''; }
    send(s, { chats: all('SELECT * FROM chats WHERE user=? ORDER BY updated DESC LIMIT 500', u.id).map(pub), memory: all('SELECT id,t FROM memory WHERE user=? ORDER BY id DESC', u.id), docs: all('SELECT id,name,length(text) AS size FROM docs WHERE user=? AND chat IS NULL ORDER BY id DESC', u.id), skills: SKILLS.map(({ p, ...x }) => x), features, brain, vision: brain ? (await llm.caps(brain).catch(() => ({}))).vision : false, fast: !llm.isLocal() }); if (brain) warm(u.id); },
  'GET /api/chats/:id': async (q, s, u, id) => { const c = mine(u, id), j = jobs.get(id); send(s, { chat: pub(c), live: !!j, turns: all('SELECT * FROM turns WHERE chat=? ORDER BY n', id).map(turnOut) }); },
  'GET /api/chats/:id/live': async (q, s, u, id) => { mine(u, id); const j = jobs.get(id); need(j, 404, 'انتهى'); stream(q, s, j, u); },
  'PATCH /api/chats/:id': async (q, s, u, id) => { mine(u, id); const t = String((await body(q, 1e4)).title || '').trim().slice(0, 80); need(t, 400, 'اكتب اسماً'); run('UPDATE chats SET title=?, named=1 WHERE id=?', t, id); send(s, { ok: 1 }); },
  'DELETE /api/chats/:id': async (q, s, u, id) => { mine(u, id); const j = jobs.get(id); if (j) { j.stop(); await j.done; } run('DELETE FROM chats WHERE id=?', id); send(s, { ok: 1 }); },
  'POST /api/chats/:id/stop': async (q, s, u, id) => { mine(u, id); await halt(id); send(s, { ok: 1 }); },
  'POST /api/chats/:id/again': async (q, s, u, id) => { mine(u, id); const b = await body(q, 1e4), t = get('SELECT * FROM turns WHERE chat=? ORDER BY n DESC LIMIT 1', id); need(t, 404, 'المحادثة فارغة'); await halt(id); charge(u); stream(q, s, start({ user: u.id, chat: id, n: t.n, cont: !!b.cont && !!t.a }), u); },
  'POST /api/chat': async (q, s, u) => {
    const b = await body(q), text = String(b.text || '').trim().slice(0, 100000), files = (Array.isArray(b.files) ? b.files : []).slice(0, 20).map(f => ({ name: String(f.name || 'ملف').slice(0, 150), text: String(f.text || '').slice(0, 3e6) })), imgs = (Array.isArray(b.images) ? b.images : []).slice(0, 8).map(String);
    need(text || files.length || imgs.length, 400, 'اكتب طلبك.'); need(imgs.every(i => /^[A-Za-z0-9+/]+=*$/.test(i)), 400, 'صورة غير صحيحة');
    let id = b.chat; if (id) { mine(u, String(id)); id = String(id); await halt(id); } charge(u);
    if (!id) { id = randomBytes(9).toString('base64url'); run('INSERT INTO chats(id,user,title,updated) VALUES(?,?,?,?)', id, u.id, (text || files[0]?.name || 'صورة').replace(/\s+/g, ' ').slice(0, 50), now()); }
    const n = (get('SELECT max(n) AS n FROM turns WHERE chat=?', id)?.n ?? -1) + 1;
    run('INSERT INTO turns(chat,n,u,mode,skill,files,at) VALUES(?,?,?,?,?,?,?)', id, n, text, MODES.has(b.mode) ? b.mode : 'chat', SKILLS.some(k => k.id === b.skill) ? b.skill : '', JSON.stringify([...files.map(f => f.name), ...imgs.map(() => 'صورة')]), now());
    for (const f of files) if (f.text) run('INSERT INTO docs(user,chat,n,name,text,at) VALUES(?,?,?,?,?,?)', u.id, id, n, f.name, f.text, now());
    for (const i of imgs) run('INSERT INTO images VALUES(?,?,?)', id, n, i);
    run('UPDATE chats SET updated=? WHERE id=?', now(), id); stream(q, s, start({ user: u.id, chat: id, n }), u); },
  'POST /api/memory': async (q, s, u) => { const t = String((await body(q, 1e4)).t || '').trim().slice(0, 300); need(t, 400, 'اكتب المعلومة'); send(s, { id: Number(run('INSERT INTO memory(user,t,at) VALUES(?,?,?)', u.id, t, now()).lastInsertRowid), t }); },
  'DELETE /api/memory/:id': async (q, s, u, id) => { run('DELETE FROM memory WHERE id=? AND user=?', +id, u.id); send(s, { ok: 1 }); },
  'POST /api/docs': async (q, s, u) => { const b = await body(q), t = String(b.text || '').slice(0, 5e6); need(t.trim(), 400, 'الملف فارغ'); need(get('SELECT count(*) AS n FROM docs WHERE user=? AND chat IS NULL', u.id).n < 300, 400, 'المكتبة ممتلئة'); const id = Number(run('INSERT INTO docs(user,name,text,at) VALUES(?,?,?,?)', u.id, String(b.name || 'مستند').slice(0, 150), t, now()).lastInsertRowid); await index(id); send(s, { id }); },
  'DELETE /api/docs/:id': async (q, s, u, id) => { run('DELETE FROM docs WHERE id=? AND user=? AND chat IS NULL', +id, u.id); send(s, { ok: 1 }); },
  'POST /api/preview': async (q, s, u) => { const h = String((await body(q, 6e6)).html || ''); for (const [k, v] of previews) if (v.exp < now()) previews.delete(k); if (previews.size > 100) previews.delete(previews.keys().next().value); const id = randomBytes(18).toString('base64url'); previews.set(id, { h, exp: now() + 6e5 }); send(s, { id }); },
  'GET /api/admin': async (q, s, u) => { need(u.admin, 403, 'للمدير فقط'); let m = [], on = [], err = ''; try { m = await llm.localModels(); } catch (e) { if (llm.isLocal()) err = e.message; } if (!llm.isLocal()) try { on = await llm.models(); } catch (e) { err = e.message; }
    const b = llm.brain(); send(s, { models: m, online: on, brain: b.id, onlineModel: b.id === 'local' ? '' : setting('model_' + b.id) || b.model, providers: Object.entries(llm.PROVIDERS).map(([id, p]) => ({ id, name: p.name, site: p.site, saved: !!setting('key_' + id) })), err, kind: llm.hasOllama ? 'ollama' : 'openai', suggest: llm.SUGGEST, pulls: Object.fromEntries(llm.pulls), set: { model: setting('model'), model_code: setting('model_code'), embed: llm.EMBED(), ctx: llm.ctxSize(), signup: setting('signup'), daily: setting('daily', '0') }, users: all('SELECT id,name,admin FROM users ORDER BY id'), features }); },
  'POST /api/admin/set': async (q, s, u) => { need(u.admin, 403, 'للمدير فقط'); const b = await body(q, 1e4); for (const k of ['model', 'model_code', 'embed', 'ctx', 'signup', 'daily']) if (k in b) { const v = String(b[k]).trim(); if (k === 'ctx') need(+v >= 4096 && +v <= 1048576, 400, 'حجم السياق من 4096 فما فوق'); if (k === 'daily') need(/^\d{1,6}$/.test(v), 400, 'رقم غير صحيح'); setSetting(k, v.slice(0, 120)); } send(s, { ok: 1 }); },
  'POST /api/admin/brain': async (q, s, u) => { need(u.admin, 403, 'للمدير فقط'); const b = await body(q, 1e4), id = String(b.id || ''); need(id === 'local' || Object.hasOwn(llm.PROVIDERS, id), 400, 'اختيار غير صحيح');
    if (id !== 'local') { const key = String(b.key || '').trim() || setting('key_' + id); need(/^[\w.\-]{16,300}$/.test(key), 400, 'الصق المفتاح كاملاً.'); if (b.key) { try { await llm.testKey(id, key); } catch (e) { if (e.code !== 'limit') throw new Http(400, e.message); } setSetting('key_' + id, key); } if (b.model) setSetting('model_' + id, String(b.model).slice(0, 120)); }
    setSetting('provider', id); send(s, { ok: 1 }); },
  'DELETE /api/admin/brain/:id': async (q, s, u, id) => { need(u.admin, 403, 'للمدير فقط'); setSetting('key_' + id, ''); if (setting('provider') === id) setSetting('provider', 'local'); send(s, { ok: 1 }); },
  'POST /api/admin/pull': async (q, s, u) => { need(u.admin, 403, 'للمدير فقط'); need(llm.hasOllama, 400, 'التنزيل متاح مع Ollama فقط'); const m = String((await body(q, 1e4)).model || '').trim(); need(/^[\w.\-/:]{2,120}$/.test(m), 400, 'اسم نموذج غير صحيح'); llm.pull(m); const e = llm.EMBED(), h = await llm.localModels().catch(() => []); if (e && m !== e && !h.some(x => x.name === e || x.name === e + ':latest')) llm.pull(e); send(s, { ok: 1 }); },
  'POST /api/admin/users': async (q, s, u) => { need(u.admin, 403, 'للمدير فقط'); const [n, p] = cred(await body(q, 1e4)); need(!get('SELECT 1 AS x FROM users WHERE name=?', n), 409, 'الاسم مستعمل.'); run('INSERT INTO users(name,hash,at) VALUES(?,?,?)', n, await hash(p), now()); send(s, { ok: 1 }); },
  'DELETE /api/admin/users/:id': async (q, s, u, id) => { need(u.admin, 403, 'للمدير فقط'); need(+id !== u.id, 400, 'لا تحذف حسابك'); for (const j of jobs.values()) if (j.user === +id) { j.stop(); await j.done; } run('DELETE FROM users WHERE id=?', +id); send(s, { ok: 1 }); },
};
const routes = Object.entries(R).map(([k, f]) => { const [m, p] = k.split(' '); return { m, re: new RegExp('^' + p.replace(':id', '([\\w-]+)') + '$'), f, open: /boot|setup|signup$|login|logout/.test(p) }; });
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' };
const CSP = "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' blob: data:; media-src blob:; font-src 'self' data:; worker-src 'self' blob:; connect-src 'self'; frame-src 'self'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'; object-src 'none'";

export const server = http.createServer(async (q, s) => {
  s.setHeader('x-content-type-options', 'nosniff'); s.setHeader('referrer-policy', 'no-referrer');
  try {
    const path = decodeURIComponent(new URL(q.url, 'http://x').pathname);
    if (path.startsWith('/preview/')) { const p = previews.get(path.slice(9)); need(p && p.exp > now(), 404, 'انتهت المعاينة'); s.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'content-security-policy': "sandbox allow-scripts allow-forms allow-modals; default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; style-src 'unsafe-inline'; img-src data: blob:; media-src data: blob:; font-src data:; worker-src blob:; frame-ancestors 'self'" }); return s.end(p.h); }
    if (path.startsWith('/api/')) {
      if (q.method !== 'GET') { const o = q.headers.origin; need(!o || new URL(o).host === q.headers.host, 403, 'مصدر غير مسموح'); } // حماية CSRF مع SameSite
      let hit = false;
      for (const r of routes) { const m = r.re.exec(path); if (!m) continue; hit = true; if (r.m !== q.method) continue; const u = r.open ? null : who(q); need(r.open || u, 401, 'سجّل الدخول أولاً.'); return await r.f(q, s, u, m[1]); }
      throw new Http(hit ? 405 : 404, 'غير موجود'); }
    need(q.method === 'GET' || q.method === 'HEAD', 405, 'غير مسموح');
    const f = normalize(path === '/' ? '/index.html' : path); need(!f.includes('..') && TYPES[extname(f)], 404, 'غير موجود');
    const d = await readFile(join(PUB, f)).catch(() => { throw new Http(404, 'غير موجود'); });
    s.writeHead(200, { 'content-type': TYPES[extname(f)], 'content-security-policy': CSP, 'cache-control': f.startsWith('/vendor/') ? 'public, max-age=604800' : 'no-cache' }); s.end(q.method === 'HEAD' ? undefined : d);
  } catch (e) { const st = e.status || (e instanceof URIError || e.code === 'ERR_INVALID_URL' ? 400 : 500); if (st === 500) console.error(e); if (s.headersSent) s.end(); else { if (st === 413) s.setHeader('connection', 'close'); send(s, { error: st === 500 ? 'خطأ في الخادم' : e.message }, st); } }
});
server.listen(PORT, HOST, () => { console.log(`رفيق يعمل: http://localhost:${server.address().port}`); if (!get('SELECT 1 AS x FROM users')) console.log(`\n  رمز الإعداد لأول حساب (المدير): ${SETUP}\n`); });
for (const g of ['SIGTERM', 'SIGINT']) process.on(g, () => { for (const j of jobs.values()) j.stop(); server.close(); server.closeAllConnections(); setTimeout(() => process.exit(0), 300); });
