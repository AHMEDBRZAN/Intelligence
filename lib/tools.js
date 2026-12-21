// الأدوات التي يستعملها رفيق بنفسه: البحث، قراءة الصفحات، الحساب، تشغيل بايثون، المكتبة
import http from 'node:http';
import https from 'node:https';
import dns from 'node:dns';
import net from 'node:net';
import { all } from './db.js';
import { search as rag } from './rag.js';

const SEARX = (process.env.SEARX_URL || '').replace(/\/+$/, ''), RUNNER = (process.env.RUNNER_URL || '').replace(/\/+$/, '');
export const features = { searx: !!SEARX, runner: !!RUNNER };

/* ---------- جلب آمن: يمنع الوصول إلى الشبكة الداخلية ---------- */
const blocked = new net.BlockList();
for (const [a, p] of [['0.0.0.0', 8], ['10.0.0.0', 8], ['100.64.0.0', 10], ['127.0.0.0', 8], ['169.254.0.0', 16], ['172.16.0.0', 12], ['192.0.0.0', 24], ['192.0.2.0', 24], ['192.88.99.0', 24], ['192.168.0.0', 16], ['198.18.0.0', 15], ['198.51.100.0', 24], ['203.0.113.0', 24], ['224.0.0.0', 4], ['240.0.0.0', 4]]) blocked.addSubnet(a, p, 'ipv4');
const pub6 = new net.BlockList(); pub6.addSubnet('2000::', 3, 'ipv6');
const bad6 = new net.BlockList(); for (const [a, p] of [['2001::', 23], ['2001:db8::', 32], ['2002::', 16]]) bad6.addSubnet(a, p, 'ipv6');
export const isPublic = ip => net.isIPv4(ip) ? !blocked.check(ip, 'ipv4') : net.isIPv6(ip) ? pub6.check(ip, 'ipv6') && !bad6.check(ip, 'ipv6') : false;
const lookup = (h, o, cb) => dns.lookup(h, { ...o, all: true }, (e, l) => {
  if (e) return cb(e); if (!l.length || !l.every(x => isPublic(x.address))) return cb(Error('عنوان غير مسموح'));
  o.all ? cb(null, l) : cb(null, l[0].address, l[0].family); });
export function fetchPage(url, signal, hops = 4) {
  return new Promise((ok, no) => {
    let u; try { u = new URL(url); } catch { return no(Error('رابط غير صحيح')); }
    const host = u.hostname.replace(/^\[|\]$/g, '');
    if (!/^https?:$/.test(u.protocol) || u.port || u.username || (net.isIP(host) && !isPublic(host))) return no(Error('رابط غير مسموح'));
    const r = (u.protocol === 'https:' ? https : http).get(u, { lookup, agent: false, signal: AbortSignal.any([AbortSignal.timeout(15000), ...(signal ? [signal] : [])]), headers: { 'user-agent': 'Mozilla/5.0 (compatible; Rafiq/1.0)', accept: 'text/html,text/plain,application/json', 'accept-encoding': 'identity' } }, s => {
      if (s.statusCode >= 300 && s.statusCode < 400 && s.headers.location) { s.resume(); return hops ? fetchPage(new URL(s.headers.location, u).href, signal, hops - 1).then(ok, no) : no(Error('تحويلات كثيرة')); }
      const ct = s.headers['content-type'] || '';
      if (s.statusCode !== 200) { s.resume(); return no(Error('الموقع رد برمز ' + s.statusCode)); }
      if (!/text|json|xml/.test(ct)) { s.resume(); return no(Error('ليست صفحة نصية')); }
      const b = []; let n = 0; const end = () => { const raw = Buffer.concat(b); let cs = /charset=["']?([\w-]+)/i.exec(ct)?.[1] || /<meta[^>]+charset=["']?([\w-]+)/i.exec(raw.subarray(0, 3000).toString('latin1'))?.[1] || 'utf-8'; let t; try { t = new TextDecoder(cs).decode(raw); } catch { t = raw.toString('utf8'); } ok({ url: u.href, ...toText(t, /html|xml/.test(ct)) }); };
      s.on('data', c => { n += c.length; b.push(c); if (n > 2e6) { s.destroy(); end(); } }); s.on('end', end); s.on('error', no);
    }); r.on('error', no); }); }
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', '#39': "'" };
const unent = s => s.replace(/&(#x?[\da-f]+|\w+);/gi, (m, e) => { if (ENT[e.toLowerCase()]) return ENT[e.toLowerCase()]; if (e[0] !== '#') return m; const n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; });
export function toText(h, html = true) {
  if (!html) return { title: '', text: h.slice(0, 200000) };
  const title = unent(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(h)?.[1] || '').trim();
  let b = h.replace(/<!--[\s\S]*?-->|<(script|style|noscript|svg|nav|footer|form|template|iframe|head)\b[\s\S]*?<\/\1>/gi, ' ');
  const m = /<(article|main)\b[\s\S]*<\/\1>/i.exec(b); if (m && m[0].length > 1500) b = m[0];
  return { title, text: unent(b.replace(/<(br|\/p|\/div|\/li|\/tr|\/h\d|\/section)\b[^>]*>/gi, '\n').replace(/<\/t[dh]>/gi, ' | ').replace(/<[^>]+>/g, ' ')).replace(/[ \t\u00a0]+/g, ' ').replace(/\s*\n\s*/g, '\n').trim() }; }

/* ---------- البحث ---------- */
export async function webSearch(q, n = 6, signal) {
  const s = AbortSignal.any([AbortSignal.timeout(20000), ...(signal ? [signal] : [])]);
  if (SEARX) {
    const r = await fetch(`${SEARX}/search?format=json&q=${encodeURIComponent(q)}`, { signal: s });
    if (!r.ok) throw Error('محرك البحث رد برمز ' + r.status);
    return (await r.json()).results.filter(x => /^https?:/.test(x.url)).slice(0, n).map(x => ({ url: x.url, title: x.title || x.url, text: x.content || '', date: x.publishedDate || '' }));
  }
  const L = /[\u0600-\u06ff]/.test(q) ? 'ar' : 'en'; // بلا SearXNG: ويكيبيديا فقط
  const r = await fetch(`https://${L}.wikipedia.org/w/api.php?action=query&list=search&format=json&srlimit=${n}&srsearch=${encodeURIComponent(q)}`, { signal: s, headers: { 'user-agent': 'Rafiq/1.0 (self-hosted assistant)' } });
  if (!r.ok) throw Error('ويكيبيديا ردت برمز ' + r.status);
  return ((await r.json()).query?.search || []).map(x => ({ url: `https://${L}.wikipedia.org/wiki/${encodeURIComponent(x.title.replace(/ /g, '_'))}`, title: x.title, text: unent(x.snippet.replace(/<[^>]+>/g, '')), date: x.timestamp }));
}

/* ---------- حاسبة آمنة بلا eval ---------- */
const FN = { sqrt: Math.sqrt, sin: Math.sin, cos: Math.cos, tan: Math.tan, asin: Math.asin, acos: Math.acos, atan: Math.atan, log: Math.log10, ln: Math.log, exp: Math.exp, abs: Math.abs, floor: Math.floor, ceil: Math.ceil, round: Math.round };
export function calc(src) {
  const s = String(src).slice(0, 500).replace(/[٠-٩]/g, d => '٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\*\*/g, '^').replace(/[,،](?=\d{3}(?!\d))/g, '').toLowerCase();
  const t = s.match(/\d+\.?\d*(?:e[+-]?\d+)?|\.\d+|[a-z]+|[-+*/^%!()]/g) || []; if (t.join('') !== s.replace(/\s/g, '')) throw Error('تعبير غير مفهوم');
  let i = 0; const eat = x => t[i] === x && ++i;
  const E = () => { let v = T(); for (;;) if (eat('+')) v += T(); else if (eat('-')) v -= T(); else return v; };
  const T = () => { let v = U(); for (;;) if (eat('*')) v *= U(); else if (eat('/')) v /= U(); else if (eat('%')) v %= U(); else return v; };
  const U = () => eat('-') ? -U() : eat('+') ? U() : P();
  const P = () => { let b = A(); while (eat('!')) { if (b < 0 || b % 1 || b > 170) throw Error('مضروب غير صالح'); let r = 1; for (let k = 2; k <= b; k++) r *= k; b = r; } return eat('^') ? b ** U() : b; };
  const A = () => { const x = t[i++]; if (x === '(') { const v = E(); if (!eat(')')) throw Error('قوس ناقص'); return v; } if (x === 'pi') return Math.PI; if (x === 'e') return Math.E; if (Object.hasOwn(FN, x || '')) { if (!eat('(')) throw Error('قوس ناقص'); const v = E(); if (!eat(')')) throw Error('قوس ناقص'); return FN[x](v); } if (x == null || !/^[\d.]/.test(x)) throw Error('تعبير غير مفهوم'); return +x; };
  const v = E(); if (i < t.length) throw Error('تعبير غير مفهوم'); if (!Number.isFinite(v)) throw Error('النتيجة غير معرّفة'); return +v.toPrecision(15); }

export async function python(code, signal) {
  if (!RUNNER) throw Error('تشغيل الكود غير مفعّل');
  const r = await fetch(RUNNER + '/run', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ code }), signal: AbortSignal.any([AbortSignal.timeout(90000), ...(signal ? [signal] : [])]) });
  if (!r.ok) throw Error('تعذّر تشغيل الكود'); return r.json(); }

/* ---------- تعريف الأدوات للنموذج ---------- */
const obj = (p, r) => ({ type: 'object', properties: p, required: r }), str = d => ({ type: 'string', description: d });
export function toolset(job) {
  const lib = () => all('SELECT id FROM docs WHERE user=? AND chat IS NULL', job.user).map(d => d.id), L = [];
  L.push({ name: 'web_search', description: 'Search the web for current facts, news, prices, people, documentation. Returns numbered sources.', parameters: obj({ query: str('Short search query, in the language likely to have the best sources') }, ['query']),
    label: a => 'أبحث: ' + a.query, async run(a) { const r = await webSearch(String(a.query).slice(0, 300), 6, job.signal); return r.map(x => { job.urls.add(x.url); return `[${job.source(x)}] ${x.title}${x.date ? ' (' + String(x.date).slice(0, 10) + ')' : ''}\n${x.url}\n${x.text}`; }).join('\n\n') || 'لا نتائج'; } });
  L.push({ name: 'read_url', description: 'Read the text of a page found by web_search or given by the user.', parameters: obj({ url: str('Exact URL') }, ['url']),
    label: a => { try { return 'أقرأ: ' + new URL(a.url).hostname; } catch { return 'أقرأ صفحة'; } },
    async run(a) { const u = String(a.url); if (!job.urls.has(u)) throw Error('افتح فقط رابطاً ظهر في نتائج البحث أو أرسله المستخدم'); const p = await fetchPage(u, job.signal); return `[${job.source({ url: u, title: p.title || u })}] ${p.title}\n${p.text.slice(0, job.pageChars)}`; } });
  L.push({ name: 'calculate', description: 'Exact arithmetic. Supports + - * / % ^ ! parentheses, sqrt sin cos tan (radians) log ln exp pi e.', parameters: obj({ expression: str('e.g. (12.5*4)^2/3') }, ['expression']), label: a => 'أحسب: ' + a.expression, run: a => String(calc(a.expression)) });
  if (RUNNER) L.push({ name: 'run_python', description: 'Run Python 3 in an isolated sandbox (no internet, no saved files). Has sympy, numpy, pandas. Use it to solve or verify maths, analyse data, and test code. Print the results.', parameters: obj({ code: str('Complete Python program that prints its result') }, ['code']),
    label: () => 'أشغّل بايثون وأتحقق', async run(a) { const r = await python(String(a.code), job.signal); return `exit=${r.code}${r.timeout ? ' (timeout)' : ''}\n${r.out}${r.err ? '\nSTDERR:\n' + r.err : ''}`.slice(0, 8000); } });
  if (lib().length) L.push({ name: 'search_library', description: "Search the user's own saved documents.", parameters: obj({ query: str('What to look for') }, ['query']), label: a => 'أبحث في مكتبتك: ' + a.query,
    async run(a) { return (await rag(lib(), String(a.query), 5, job.signal)).map(c => `(${c.name}، مقطع ${c.i + 1})\n${c.text}`).join('\n\n') || 'لا يوجد في المكتبة'; } });
  return L; }
