import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import http from 'node:http';
import { fake, seen, online } from './fake.js';

const dir = mkdtempSync(join(tmpdir(), 'rafiq-')); let B, srv, T;
const mk = () => { let c = ''; return async (p, b, m) => { const r = await fetch(B + p, { method: m || (b ? 'POST' : 'GET'), headers: { ...(b ? { 'content-type': 'application/json' } : {}), cookie: c }, body: b && JSON.stringify(b) }); const k = r.headers.get('set-cookie'); if (k) c = k.split(';')[0]; return r; }; };
const A = mk(), U = mk();
const ev = async r => { assert.equal(r.status, 200, await (r.status === 200 ? '' : r.text())); return (await r.text()).trim().split('\n').map(JSON.parse); };
const txt = e => e.filter(x => x.t === 'text').map(x => x.d).join('');
before(async () => {
  await new Promise(r => fake.listen(0, '127.0.0.1', r)); const f = 'http://127.0.0.1:' + fake.address().port;
  const run = http.createServer((q, s) => { q.resume(); q.on('end', () => s.end(JSON.stringify({ code: 0, out: '5050\n', err: '', timeout: false }))); }); await new Promise(r => run.listen(0, '127.0.0.1', r)); fake.on('close', () => run.close());
  Object.assign(process.env, { DATA_DIR: dir, PORT: '0', LLM_URL: f, GROQ_URL: f, SEARX_URL: f, RUNNER_URL: 'http://127.0.0.1:' + run.address().port, SETUP_CODE: 'abc123' });
  srv = (await import('../server.js')).server; if (!srv.listening) await new Promise(r => srv.once('listening', r)); B = 'http://127.0.0.1:' + srv.address().port; T = await import('../lib/tools.js'); });
after(() => { srv.close(); srv.closeAllConnections(); fake.close(); fake.closeAllConnections(); rmSync(dir, { recursive: true, force: true }); });

test('الإعداد يحتاج الرمز ويُغلق بعد أول حساب', async () => {
  assert.equal((await A('/api/state')).status, 401);
  assert.equal((await A('/api/setup', { name: 'ahmed', password: 'password1', code: 'no' })).status, 403);
  assert.equal((await A('/api/setup', { name: 'ahmed', password: 'password1', code: 'abc123' })).status, 200);
  assert.equal((await U('/api/setup', { name: 'x2', password: 'password1', code: 'abc123' })).status, 403);
  assert.equal((await U('/api/signup', { name: 'x2', password: 'password1' })).status, 403);
  assert.equal((await A('/api/admin/users', { name: 'sara', password: 'password2' })).status, 200);
  assert.equal((await U('/api/login', { name: 'sara', password: 'wrong-pass' })).status, 401);
  assert.equal((await U('/api/login', { name: 'sara', password: 'password2' })).status, 200); });
let id;
test('محادثة، ذاكرة، وأين توقفنا', async () => {
  const e = await ev(await A('/api/chat', { text: 'مرحبا اسمي علي' })); id = e[0].chat.id; assert.match(txt(e), /أهلاً/);
  const s = e.find(x => x.t === 'state'); assert.equal(s.chat.stopped, 'أنهينا الجزء الأول');
  assert.ok((await (await A('/api/state')).json()).memory.some(m => m.t === 'اسمه علي'));
  await ev(await A('/api/chat', { chat: id, text: 'وين وصلنا' })); const m = seen.filter(x => !x.format && x.options.num_predict !== 1).at(-1).messages; assert.match(m[0].content, /اسمه علي/); assert.ok(m.some(x => x.content.includes('اسمي علي'))); });
test('عزل المستخدمين والصلاحيات', async () => {
  for (const [p, b, m] of [['/api/chats/' + id], ['/api/chats/' + id, {}, 'DELETE'], ['/api/chats/' + id + '/again', {}], ['/api/chat', { chat: id, text: 'x' }]]) assert.equal((await U(p, b, m)).status, 404, p);
  assert.equal((await U('/api/admin')).status, 403); assert.equal((await U('/api/admin/set', { signup: 1 })).status, 403);
  const mem = (await (await A('/api/state')).json()).memory[0].id; await U('/api/memory/' + mem, {}, 'DELETE'); assert.ok((await (await A('/api/state')).json()).memory.some(x => x.id === mem));
  assert.equal((await fetch(B + '/api/login', { method: 'POST', headers: { origin: 'https://evil.example', 'content-type': 'application/json' }, body: '{}' })).status, 403);
  for (const p of ['/..%2fserver.js', '/%2e%2e/server.js', '/../data/rafiq.db', '/%zz']) assert.ok([400, 404].includes((await fetch(B + p)).status), p); });
test('أداة بايثون ثم الجواب', async () => { const e = await ev(await A('/api/chat', { text: 'مسألة جمع', mode: 'math' })); assert.match(txt(e), /5050/); assert.ok(e.some(x => x.t === 'step' && /بايثون/.test(x.s))); });
test('لا يفتح رابطاً داخلياً', async () => { const e = await ev(await A('/api/chat', { text: 'افتح داخلي http://127.0.0.1/' })); assert.match(txt(e), /خطأ/); });
test('منع العناوين الخاصة', async () => { for (const h of ['127.0.0.1', '10.1.1.1', '169.254.169.254', '192.168.1.1', '::1', '::ffff:127.0.0.1', 'fd00::1', '64:ff9b::7f00:1']) assert.equal(T.isPublic(h), false, h); assert.ok(T.isPublic('8.8.8.8')); assert.ok(T.isPublic('2606:4700::1111')); for (const u of ['http://localhost/', 'http://[::1]/', 'http://2130706433/', 'file:///etc/passwd', 'http://8.8.8.8:22/']) await assert.rejects(T.fetchPage(u), u); });
test('بحث عميق بمصادر', async () => { const e = await ev(await A('/api/chat', { text: 'ابحث بعمق', mode: 'deep' })); assert.match(txt(e), /\[1\]/); const src = e.filter(x => x.t === 'src').at(-1).src; assert.equal(src.length, 3); assert.ok(src.every(s => s.url.startsWith('https:'))); });
test('يفحص الكود ويصلح الخطأ بنفسه', async () => { const e = await ev(await A('/api/chat', { text: 'ابن تطبيق', mode: 'code' })); assert.ok(e.some(x => /أصلحه/.test(x.s || ''))); assert.ok(e.some(x => /سليم/.test(x.s || ''))); assert.match(txt(e), /صححته/); });
test('يغلق كتلة كود نسيها النموذج ثم يفحصها', async () => { const e = await ev(await A('/api/chat', { text: 'صفحة بلا إغلاق', mode: 'code' })); assert.match(txt(e), /<\/button>\n```\n$/); assert.ok(e.some(x => /سليم/.test(x.s || ''))); });
test('إكمال رد مقطوع', async () => { const e = await ev(await A('/api/chat', { text: 'مقطوع' })), c = e[0].chat.id; assert.ok(e.find(x => x.t === 'done').cut); await ev(await A(`/api/chats/${c}/again`, { cont: true })); const t = (await (await A('/api/chats/' + c)).json()).turns; assert.equal(t.length, 1); assert.equal(t[0].a, 'نص ناقص والنهاية.'); });
test('الإيقاف فوري، والرسالة الجديدة توقف القديمة، والعمل يستمر بعد قطع الاتصال', async () => {
  const go = async b => { const r = await A('/api/chat', b), rd = r.body.getReader(), j = JSON.parse(new TextDecoder().decode((await rd.read()).value).split('\n')[0]); return [rd, j.chat.id]; };
  const [rd, c] = await go({ text: 'نص طويل' }); await rd.cancel(); await new Promise(r => setTimeout(r, 400));
  assert.equal((await (await A('/api/chats/' + c)).json()).live, true); const t0 = Date.now(); await A(`/api/chats/${c}/stop`, {}); assert.ok(Date.now() - t0 < 1000);
  let x = await (await A('/api/chats/' + c)).json(); assert.equal(x.live, false); assert.ok(x.turns[0].a.length > 10 && x.turns[0].cut);
  const [r2] = await go({ chat: c, text: 'نص طويل ثاني' }); await r2.cancel(); const e = await ev(await A('/api/chat', { chat: c, text: 'مرحبا' })); assert.match(txt(e), /أهلاً/);
  x = await (await A('/api/chats/' + c)).json(); assert.equal(x.turns.length, 3); assert.ok(x.turns.every(t => !t.running)); assert.match((await (await A(`/api/chats/${c}/again`, {})).text()), /أهلاً/); });
test('العقل السريع: فحص المفتاح، الجواب، الحد المجاني، ولا يتسرب المفتاح', async () => {
  assert.equal((await U('/api/admin/brain', { id: 'groq', key: 'gsk_goodkey_1234567890' })).status, 403);
  assert.equal((await A('/api/admin/brain', { id: 'groq', key: 'gsk_wrongkey_123456789' })).status, 400); assert.equal((await A('/api/admin/brain', { id: '__proto__', key: 'x' })).status, 400);
  assert.equal((await A('/api/admin/brain', { id: 'groq', key: 'gsk_goodkey_1234567890' })).status, 200);
  const e = await ev(await A('/api/chat', { text: 'مرحبا' })); assert.equal(txt(e), 'جواب سريع'); assert.equal(e.find(x => x.t === 'state').chat.title, 'سريع'); assert.equal(online.at(-1).model, 'openai/gpt-oss-20b'); assert.equal(online.at(-2).model, 'openai/gpt-oss-120b');
  assert.match((await ev(await A('/api/chat', { text: 'حد' }))).find(x => x.t === 'done').err, /12 ثانية/); assert.equal(txt(await ev(await A('/api/chat', { text: 'أداة معطوبة' }))), 'جواب سريع');
  for (const p of ['/api/admin', '/api/state']) assert.ok(!(await (await A(p)).text()).includes('goodkey')); assert.equal((await A('/api/admin/brain', { id: 'local' })).status, 200); assert.match(txt(await ev(await A('/api/chat', { text: 'مرحبا' }))), /أهلاً/); });
test('مستند طويل: يسترجع المقطع الصحيح', async () => {
  const L = Array.from({ length: 4000 }, (_, i) => `الفقرة رقم ${i} تتحدث عن موضوع عام في الإدارة والتنظيم.`); L[2500] = 'رمز الخزنة السري في الملحق هو بنفسج.';
  await ev(await A('/api/chat', { text: 'ما هو رمز الخزنة في الملحق؟', files: [{ name: 'كتاب.txt', text: L.join('\n') }] })); const m = seen.filter(x => !x.format && x.options.num_predict !== 1).at(-1).messages; assert.match(m[0].content, /بنفسج/); assert.ok(JSON.stringify(m).length < 60000); });
test('المكتبة خاصة بصاحبها', async () => { const d = await (await A('/api/docs', { name: 'دليل', text: 'رقم الصيانة 5599' })).json(); await ev(await U('/api/chat', { text: 'مرحبا' })); assert.ok(!seen.filter(x => !x.format && x.options.num_predict !== 1).at(-1).tools.some(t => t.function.name === 'search_library')); await U('/api/docs/' + d.id, {}, 'DELETE'); assert.equal((await (await A('/api/state')).json()).docs.length, 1); });
test('المعاينة معزولة', async () => { const { id: p } = await (await A('/api/preview', { html: '<h1>x</h1>' })).json(), r = await fetch(B + '/preview/' + p); assert.match(r.headers.get('content-security-policy'), /^sandbox allow-scripts(?!.*allow-same-origin)/); });
test('الحاسبة', () => { for (const [e, v] of [['2+3*4', 14], ['-2^2', -4], ['(1+2)^3/3', 9], ['5!', 120], ['sqrt(16)+10%3', 5], ['٢×٣', 6], ['1,000+1', 1001], ['2^3^2', 512]]) assert.equal(T.calc(e), v, e); for (const e of ['process.exit()', '1/0', '2+', 'constructor(1)', '']) assert.throws(() => T.calc(e), undefined, e); });
test('حد محاولات الدخول', async () => { let s; for (let i = 0; i < 14; i++) s = (await fetch(B + '/api/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'ahmed', password: 'bad' }) })).status; assert.equal(s, 429); });
test('حذف المستخدم يحذف بياناته', async () => { const u = (await (await A('/api/admin')).json()).users.find(x => x.name === 'sara'); await A('/api/admin/users/' + u.id, {}, 'DELETE'); assert.equal((await U('/api/state')).status, 401); });
