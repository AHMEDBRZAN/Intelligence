// واجهة رفيق
{
const $ = i => document.getElementById(i);
const el = (t, p = {}, ...k) => { const e = document.createElement(t); for (const [a, v] of Object.entries(p)) a in e && a !== 'list' ? e[a] = v : e.setAttribute(a, v); e.append(...k.filter(x => x != null)); return e; };
const api = async (path, body, method) => { let r; try { r = await fetch('/api/' + path, body || method ? { method: method || 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body || {}) } : {}); } catch { throw Error('الخادم غير متصل'); } if (r.status === 401 && !/login/.test(path)) { gate(); } if (!r.ok) throw Error((await r.json().catch(() => ({}))).error || 'حدث خطأ'); return r; };
const J = async (...a) => (await api(...a)).json();
const MODES = [['chat', 'محادثة'], ['web', 'بحث ويب'], ['deep', 'بحث عميق'], ['math', 'حل مسائل'], ['code', 'برمجة']];
const START = [['ابنِ لي تطبيقاً', 'تطبيق ويب يعمل مع معاينة مباشرة وتنزيل', 'code', 'ابنِ لي تطبيق ويب عربي لـ '], ['حل لي مسألة', 'رياضيات وفيزياء وإحصاء مع التحقق من الناتج', 'math', ''], ['ابحث لي بعمق', 'عدة عمليات بحث ثم تقرير بمصادره', 'deep', 'ابحث بعمق عن '], ['افهم ملفاً', 'PDF، وورد، إكسل، صور، فيديو، كود', 'file', '']];
let S = { chats: [], memory: [], docs: [], skills: [], features: {} }, me = null, cur = null, turns = [], mode = 'chat', skill = null, att = [], busy = false, conn = null, opening = 0;
const LS = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k, v) { try { localStorage.setItem(k, v); } catch {} } };

/* ---------- الدخول ---------- */
async function gate() {
  const b = await fetch('/api/boot').then(r => r.json()).catch(() => null); me = b?.user || null;
  if (me) { $('gate').hidden = true; return refresh(); }
  $('gate').hidden = false; let mk = !!b?.setup;
  const draw = () => { const f = (id, ph, type = 'text', ac = 'off') => el('input', { id, name: id, type, placeholder: ph, 'aria-label': ph, autocomplete: ac, required: true, spellcheck: false });
    $('auth').replaceChildren(el('h1', { textContent: 'رفيق' }), el('p', { textContent: !b ? 'الخادم غير متصل.' : b.setup ? 'أنشئ حساب المدير. رمز الإعداد مكتوب في شاشة الخادم.' : mk ? 'أنشئ حسابك' : 'ادخل إلى حسابك' }),
      ...(b?.setup ? [f('code', 'رمز الإعداد')] : []), f('name', 'الاسم', 'text', 'username'), f('password', mk ? 'كلمة مرور من 8 أحرف' : 'كلمة المرور', 'password', mk ? 'new-password' : 'current-password'), el('p', { className: 'err', id: 'aerr' }), el('button', { className: 'go', textContent: mk ? 'إنشاء الحساب' : 'دخول' }),
      ...(b?.signup && !b.setup ? [el('button', { type: 'button', textContent: mk ? 'لدي حساب' : 'إنشاء حساب جديد', onclick() { mk = !mk; draw(); } })] : [])); };
  draw();
  $('auth').onsubmit = async e => { e.preventDefault(); const F = Object.fromEntries(new FormData($('auth'))); try { await J(b?.setup ? 'setup' : mk ? 'signup' : 'login', F); location.reload(); } catch (x) { $('aerr').textContent = x.message; } }; }
async function refresh() { try { S = await J('state'); } catch (e) { $('save').textContent = e.message; return; } $('save').textContent = me.name; warn(); list(); setMode(mode); }
function warn() { const w = $('warn'); w.hidden = !!S.brain; if (!S.brain) w.replaceChildren(el('b', { textContent: 'رفيق بلا عقل بعد' }), el('p', { style: 'margin:4px 0', textContent: me.admin ? 'نزّل نموذجاً مفتوحاً مرة واحدة، وبعدها يعمل على جهازك.' : 'اطلب من المدير تنزيل نموذج.' }), me.admin ? el('button', { textContent: 'اختيار النموذج', onclick: settings }) : null); }

/* ---------- أدوات عامة ---------- */
const dlg = (t, ...k) => { $('dT').textContent = t; $('dB').replaceChildren(...k.filter(x => x != null)); if (!$('dlg').open) $('dlg').showModal(); };
document.querySelectorAll('.dx').forEach(b => b.onclick = () => b.closest('dialog').close());
$('show').addEventListener('close', () => { $('fr').src = 'about:blank'; });
const side = o => { $('side').classList.toggle('open', o); $('shade').hidden = !o; };
$('menu').onclick = () => side(true); $('shade').onclick = () => side(false);
const flash = (b, s) => { const o = b.dataset.o ||= b.textContent; b.textContent = s; setTimeout(() => b.textContent = o, 1600); };
const copy = async (b, s) => { try { await navigator.clipboard.writeText(s); } catch { const a = el('textarea', { value: s, style: 'position:fixed;opacity:0' }); (b.closest('dialog') || document.body).append(a); a.select(); const ok = document.execCommand('copy'); a.remove(); if (!ok) return flash(b, 'تعذّر النسخ'); } flash(b, 'نُسخ'); };
const saveFile = (name, data, type = 'text/plain;charset=utf-8') => { const u = URL.createObjectURL(data instanceof Blob ? data : new Blob([data], { type })); const a = el('a', { href: u, download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(u), 5000); };
let speaking = null;
const say = (b, s) => { const y = speechSynthesis; y.cancel(); if (speaking === b) { speaking = null; b.textContent = 'اسمع'; return; } if (speaking) speaking.textContent = 'اسمع'; const t = s.replace(/```[\s\S]*?```/g, ' ').replace(/[*_#`>|$\\[\]]/g, ' '), v = y.getVoices().find(v => /^ar/i.test(v.lang)); speaking = b; b.textContent = 'إيقاف الصوت'; const parts = t.match(/[^.!؟?\n]{1,220}[.!؟?\n]?/g) || []; parts.forEach((p, i) => { const u = new SpeechSynthesisUtterance(p); if (/[\u0600-\u06ff]/.test(p)) { u.lang = 'ar'; if (v) u.voice = v; } if (i === parts.length - 1) u.onend = () => { if (speaking === b) { speaking = null; b.textContent = 'اسمع'; } }; y.speak(u); }); };

/* ---------- عرض النص ---------- */
const fence = /^(`{3,})([^\n`]*)\n([\s\S]*?)\n?^\1[ \t]*$/gm;
const pathOf = i => { const m = /file=["']?([^\s"']+)/.exec(i || ''); return m ? m[1].replace(/\\/g, '/').split('/').filter(x => x && x !== '.' && x !== '..').join('/') : ''; };
const project = () => { const f = new Map(); for (const t of turns) for (const m of (t.a || '').matchAll(fence)) { const p = pathOf(m[2]); if (p) f.set(p, m[3]); } return f; };
marked.use({ gfm: true, breaks: true, renderer: { code(a) { const e = document.createElement('pre'); e.dataset.i = a.lang || ''; e.textContent = a.text; return e.outerHTML; } } });
const TAGS = 'p br hr h1 h2 h3 h4 h5 h6 ul ol li a strong em del b i code pre blockquote table thead tbody tr th td sup sub'.split(' ');
function render(box, text, src = []) {
  const math = [], hold = (s, d) => `\u2063M${math.push([s, d]) - 1}\u2063`;
  text = text.split(/(^`{3,}[^\n]*\n[\s\S]*?(?:^`{3,}[ \t]*$|(?![\s\S]))|`[^`\n]+`)/m).map((s, i) => i % 2 ? s : s
    .replace(/\$\$([\s\S]+?)\$\$/g, (m, a) => hold(a, true)).replace(/\\\[([\s\S]+?)\\\]/g, (m, a) => hold(a, true)).replace(/\\\((.+?)\\\)/g, (m, a) => hold(a, false)).replace(/(?<![\w\\$])\$(?!\s)([^$\n]+?)(?<!\s)\$(?![\w$])/g, (m, a) => hold(a, false))
    .replace(/\[(\d{1,2})\](?!\()/g, (m, n) => src[n - 1] ? `[\\[${n}\\]](${src[n - 1].url.replace(/[()\s]/g, encodeURIComponent)})` : m)).join('');
  box.innerHTML = DOMPurify.sanitize(marked.parse(text), { ALLOWED_TAGS: TAGS, ALLOWED_ATTR: ['href', 'data-i', 'start', 'align'] });
  if (math.length) { const w = document.createTreeWalker(box, NodeFilter.SHOW_TEXT), L = []; while (w.nextNode()) if (w.currentNode.data.includes('\u2063')) L.push(w.currentNode);
    for (const n of L) n.replaceWith(...n.data.split(/\u2063M(\d+)\u2063/).map((s, i) => { if (i % 2 === 0) return s; const [t, d] = math[s], e = el('span'); try { katex.render(t, e, { displayMode: d, throwOnError: false, trust: false, maxExpand: 200, maxSize: 20 }); } catch { e.textContent = t; } return e; })); }
  for (const a of box.querySelectorAll('a')) { if (!/^https?:/i.test(a.getAttribute('href') || '')) a.removeAttribute('href'); else { a.target = '_blank'; a.rel = 'noopener noreferrer'; } }
  for (const t of box.querySelectorAll('table')) { const w = el('div', { className: 'scroll' }); t.replaceWith(w); w.append(t); }
  for (const x of box.querySelectorAll('p,li,h1,h2,h3,td,th,blockquote')) x.dir = 'auto';
  for (const p of box.querySelectorAll('pre')) {
    const info = p.dataset.i || '', code = p.textContent, path = pathOf(info), lang = info.split(/\s/)[0], bar = el('div');
    bar.append(el('span', { textContent: path || lang || 'نص' }), el('button', { textContent: 'نسخ', onclick() { copy(this, code); } }));
    if (/^html?$/i.test(lang) || /\.html?$/i.test(path)) bar.append(el('button', { textContent: 'معاينة', onclick() { path ? preview(path) : showHtml(code); } }));
    bar.append(el('button', { textContent: 'تنزيل', onclick() { saveFile((path || 'code.' + (/^[a-z0-9]{1,6}$/i.test(lang) ? lang : 'txt')).split('/').pop(), code); } }));
    const w = el('div', { className: 'box' }); p.replaceWith(w); w.append(bar, p); } }

/* ---------- المعاينة ---------- */
const SHIM = `<script>(()=>{const mk=()=>{const m={};return{getItem:k=>k in m?m[k]:null,setItem:(k,v)=>{m[k]=String(v)},removeItem:k=>{delete m[k]},clear:()=>{for(const k in m)delete m[k]},key:i=>Object.keys(m)[i]??null,get length(){return Object.keys(m).length}}};for(const n of['localStorage','sessionStorage'])try{self[n].length}catch{Object.defineProperty(self,n,{value:mk()})}const s=m=>parent.postMessage({rafiq:String(m).slice(0,600)},'*');addEventListener('error',e=>s((e.message||'تعذّر تحميل ملف')+(e.lineno?' (سطر '+e.lineno+')':'')),true);addEventListener('unhandledrejection',e=>s(e.reason?.message||e.reason))})()<\/script>`;
async function showHtml(h) { $('fix').hidden = true; if (!$('show').open) $('show').showModal(); try { const { id } = await J('preview', { html: /<head[^>]*>/i.test(h) ? h.replace(/<head[^>]*>/i, m => m + SHIM) : SHIM + h }); $('fr').src = '/preview/' + id; } catch (e) { $('fix').textContent = e.message; $('fix').hidden = false; } }
function preview(path) {
  const f = project(); let h = f.get(path); if (h == null) return;
  const dir = path.includes('/') ? path.replace(/[^/]*$/, '') : '', at = r => { if (/^(https?:)?\/\//.test(r)) return; const o = []; for (const s of ((r[0] === '/' ? '' : dir) + r.split(/[?#]/)[0]).split('/')) { if (s === '..') o.pop(); else if (s && s !== '.') o.push(s); } return f.get(o.join('/')); };
  h = h.replace(/<link\b[^>]*>/gi, m => { const r = /href=["']([^"']+)/i.exec(m), c = r && /stylesheet/i.test(m) ? at(r[1]) : null; return c != null ? '<style>' + c + '</style>' : m; });
  h = h.replace(/<script\b([^>]*)\bsrc=["']([^"']+)["']([^>]*)>\s*<\/script>/gi, (m, a, r, b) => { const c = at(r); if (c == null) return m; const t = (a + b).replace(/\b(defer|async)\b(=["'][^"']*["'])?/gi, ''), late = /\bdefer\b/i.test(a + b) && !/module/i.test(t); return late ? `<script${t}>addEventListener('DOMContentLoaded',()=>{const s=document.createElement('script');s.textContent=${JSON.stringify(c).replace(/</g, '\\u003c')};document.body.append(s)})<\/script>` : `<script${t}>${c.replace(/<\/script/gi, '<\\/script')}<\/script>`; });
  showHtml(h); }
addEventListener('message', e => { if (e.source !== $('fr').contentWindow || typeof e.data?.rafiq !== 'string' || !$('fix').hidden) return; const m = e.data.rafiq; $('fix').replaceChildren('خطأ في التشغيل: ' + m + ' ', el('button', { className: 'ln', textContent: 'أصلحه', disabled: busy, onclick() { $('show').close(); setMode('code'); ask('ظهر هذا الخطأ عند تشغيل المعاينة، جد سببه وأصلحه:\n' + m); } })); $('fix').hidden = false; });
$('bFiles').onclick = () => { const f = project(); dlg('ملفات المشروع', el('ul', {}, ...[...f].map(([p, c]) => el('li', {}, el('div', { textContent: p, dir: 'ltr', style: 'text-align:right;overflow-wrap:anywhere' }), /\.html?$/i.test(p) ? el('button', { className: 'ln', textContent: 'معاينة', onclick() { $('dlg').close(); preview(p); } }) : null, el('button', { textContent: 'نسخ', onclick() { copy(this, c); } })))), el('div', { className: 'btns' }, el('button', { className: 'go', textContent: 'تنزيل الكل ZIP', async onclick() { const z = new (await loadZip())(); for (const [p, c] of f) z.file(p, c); saveFile('project.zip', await z.generateAsync({ type: 'blob' })); } }))); };

/* ---------- المرفقات ---------- */
async function attach(list) { for (const f of list) { const a = { name: f.name, busy: true }; att.push(a); drawAtt(); try { Object.assign(a, await readFile(f)); if (!a.text.trim() && !a.imgs.length) throw Error('لا يوجد نص مقروء'); if (a.imgs.length && !S.vision && !a.text.trim()) a.note = 'النموذج الحالي لا يرى الصور'; } catch (e) { a.err = /[\u0600-\u06ff]/.test(e.message || '') ? e.message : 'تعذّرت قراءته'; } a.busy = false; drawAtt(); } }
const chip = (t, x, bad) => el('span', { className: bad ? 'err' : '' }, el('bdi', { textContent: t, style: 'overflow:hidden;text-overflow:ellipsis' }), el('button', { textContent: '×', 'aria-label': 'إزالة', onclick: x }));
function drawAtt() { $('att').replaceChildren(...(skill ? [chip('مهارة: ' + skill.n, () => { skill = null; drawAtt(); })] : []), ...att.map(a => chip(a.name + (a.busy ? ' … يُقرأ' : a.err ? ': ' + a.err : a.note ? ' (' + a.note + ')' : ''), () => { att = att.filter(x => x !== a); drawAtt(); }, a.err))); btn(); }
$('bAtt').onclick = () => $('file').click(); $('file').onchange = e => { attach([...e.target.files]); e.target.value = ''; };
addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); if (e.dataTransfer.files.length) attach([...e.dataTransfer.files]); });
$('q').addEventListener('paste', e => { if (e.clipboardData.files.length) { e.preventDefault(); attach([...e.clipboardData.files]); } });

/* ---------- السؤال والجواب ---------- */
const near = () => $('log').scrollHeight - $('log').scrollTop - $('log').clientHeight < 160, down = () => { $('log').scrollTop = 1e9; };
let beat = 0, since = 0; // آخر نبضة من الخادم، وبداية الانتظار
const label = t => { const n = t.el?.querySelector('.now'); if (n) n.textContent = t.running ? (t.steps?.at(-1) || 'أفكر') + (t.a ? '' : ' … ' + Math.max(0, Math.round((Date.now() - since) / 1000)) + ' ث') : ''; };
setInterval(() => { const t = turns.at(-1); if (busy && t?.running) { label(t); if (conn && Date.now() - beat > 40000) conn.cancel().catch(() => {}); } }, 1000);
document.addEventListener('visibilitychange', () => { if (!document.hidden && busy && conn && Date.now() - beat > 17000) conn.cancel().catch(() => {}); });
async function follow(res, t) { // يقرأ الرد وهو يُكتب
  const k = opening, box = t.el.querySelector('.ai'); let raf = 0, buf = '', ended = false; const d = new TextDecoder(), rd = res.body.getReader(); conn = rd; beat = Date.now();
  const draw = () => { raf = 0; if (k !== opening || ended) return; const s = near(); render(box, t.a, t.src); label(t); if (s) down(); };
  const on = e => {
    if (e.t === 'start') { if (k === opening) cur = e.chat; t.n = e.n; t.a = e.text; t.src = e.src; t.steps = e.steps; t.running = 1; up(e.chat); label(t); if (t.a) draw(); }
    else if (e.t === 'text') { t.a += e.d; raf ||= requestAnimationFrame(draw); }
    else if (e.t === 'step') { t.steps.push(e.s); const s = near(); label(t); if (s) down(); }
    else if (e.t === 'src') t.src = e.src;
    else if (e.t === 'done') { ended = true; t.err = e.err; t.cut = e.cut; t.running = 0; if (k === opening) { const s = near(); busy = false; paint(t); turns.forEach(x => x !== t && tools(x)); if (s) down(); head(); btn(); } }
    else if (e.t === 'state') { up(e.chat); if (k === opening) { Object.assign(cur, e.chat); head(); } list(); } };
  try { for (;;) { const { value, done } = await rd.read(); if (done) break; beat = Date.now(); buf += d.decode(value, { stream: true }); let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l) on(JSON.parse(l)); } } } catch {}
  if (conn === rd) conn = null;
  if (!ended && k === opening) { await new Promise(r => setTimeout(r, 1200)); if (k === opening) back(); } }
// انقطع الاتصال: اسأل الخادم ماذا حدث فعلاً وعد إلى الرد الجاري
async function back() { const k = opening; try { if (!cur) { S.chats = (await J('state')).chats; if (k !== opening) return; if (S.chats[0]) cur = S.chats[0]; else return home(); } } catch { return setTimeout(() => { if (k === opening) back(); }, 4000); } open(cur, true); }
const up = c => { const i = S.chats.findIndex(x => x.id === c.id); if (i >= 0) S.chats.splice(i, 1); S.chats.unshift(c); list(); };
async function go(path, body, t) { busy = true; since = Date.now(); btn(); t.err = ''; t.cut = false; t.running = 1; t.el.querySelector('.meta').replaceChildren(); label(t); const k = opening; let r;
  try { r = await api(path, body); } catch (e) { if (k !== opening) return; busy = false; t.running = 0; t.err = e.message; btn(); paint(t);
    if (path === 'chat') { turns = turns.filter(x => x !== t); if (!$('q').value) { $('q').value = t.u; grow(); } } return; } // لم تُحفظ الرسالة: أعدها إلى مربع الكتابة
  await follow(r, t); }
async function halt() { const k = opening, id = cur?.id; $('send').disabled = true; const t = turns.at(-1); if (t?.el) t.el.querySelector('.now').textContent = 'أوقف الرد…';
  try { if (id) await J(`chats/${id}/stop`, {}); } catch {} setTimeout(() => { if (k === opening && busy) back(); }, 1500); }
function ask(text) {
  if (busy) return; const ok = att.filter(a => !a.busy && !a.err); if (!text.trim() && !ok.length) return;
  if (!cur) { turns = []; $('talk').replaceChildren(); }
  document.querySelector('#talk .stop')?.remove();
  const imgs = ok.flatMap(a => a.imgs).slice(0, 8), t = { u: text.trim(), a: '', mode, skill: skill?.id || '', files: ok.map(a => a.name), src: [], steps: [], imgs };
  turns.push(t); const b = { chat: cur?.id, text: t.u, mode, skill: t.skill, files: ok.filter(a => a.text).map(a => ({ name: a.name, text: a.text })), images: imgs };
  att = []; skill = null; drawAtt(); $('q').value = ''; LS.set('rafiq-draft', ''); grow(); $('home').hidden = true; $('talk').hidden = false; $('talk').append(node(t)); down(); go('chat', b, t); }

/* ---------- رسم المحادثة ---------- */
function node(t) { const k = [MODES.find(m => m[0] === t.mode && t.mode !== 'chat')?.[1], S.skills.find(s => s.id === t.skill)?.n].filter(Boolean).join('، ');
  const m = el('div', { className: 'me', dir: 'auto' }, k ? el('small', { textContent: k }) : null, t.u, t.files?.length ? el('small', { textContent: 'مرفقات: ' + t.files.join('، ') }) : null);
  for (const b of t.imgs || []) m.append(el('img', { src: 'data:image/jpeg;base64,' + b, alt: '' }));
  return t.el = el('section', {}, m, el('div', { className: 'ai' }), el('p', { className: 'now', role: 'status' }), el('div', { className: 'meta' })); }
function paint(t) { render(t.el.querySelector('.ai'), t.a || '', t.src); label(t); tools(t); }
function tools(t) {
  if (t.running) return; const last = t === turns.at(-1), k = [], used = new Set([...(t.a || '').matchAll(/\[(\d{1,2})\]/g)].map(m => +m[1])), src = (t.src || []).map((s, i) => [s, i + 1]).filter(([, n]) => !used.size || used.has(n));
  if (src.length) k.push(el('details', { className: 'src' }, el('summary', { textContent: 'المصادر (' + src.length + ')' }), el('ol', {}, ...src.map(([s, n]) => el('li', { value: n }, el('a', { href: /^https?:/.test(s.url) ? s.url : '#', target: '_blank', rel: 'noopener noreferrer', textContent: s.title, dir: 'auto' }))))));
  if (t.steps?.length > 2) k.push(el('details', { className: 'how' }, el('summary', { textContent: 'كيف وصلت للجواب' }), el('ul', {}, ...t.steps.map(s => el('li', { textContent: s, dir: 'auto' })))));
  if (t.err) k.push(el('p', { className: 'err', textContent: t.err })); else if (!t.a) k.push(el('p', { className: 'dim', textContent: 'أُوقف هذا الرد قبل أن يبدأ.' }));
  const a = el('div', { className: 'act' }); if (t.a) { a.append(el('button', { textContent: 'نسخ', onclick() { copy(this, t.a); } })); if ('speechSynthesis' in self) a.append(el('button', { textContent: 'اسمع', onclick() { say(this, t.a); } })); }
  if (last && cur) { if (t.cut && t.a) a.append(el('button', { textContent: 'أكمل من حيث انقطع', className: 'go', onclick() { go(`chats/${cur.id}/again`, { cont: true }, t); } })); if (t.n != null) a.append(el('button', { textContent: 'أعد الرد', onclick() { t.a = ''; t.src = []; t.steps = []; paint(t); go(`chats/${cur.id}/again`, {}, t); } })); }
  k.push(a); t.el.querySelector('.meta').replaceChildren(...k); }
const stopBox = (c, f) => [el('small', { textContent: 'توقفنا هنا' }), el('b', { textContent: c.stopped || c.title }), c.next ? el('p', { textContent: 'التالي: ' + c.next }) : null, el('button', { textContent: 'نكمل', onclick: f })].filter(Boolean);
function head() { $('title').textContent = cur ? cur.title : 'محادثة جديدة'; $('bExp').hidden = !turns.length; const n = project().size; $('bFiles').hidden = !n; $('bFiles').textContent = 'الملفات ' + n; }
function list() {
  const q = $('find').value.trim(), r = S.chats.filter(c => !q || [c.title, c.summary, c.stopped].join(' ').includes(q));
  $('chats').replaceChildren(...r.map(c => el('div', { className: c.id === cur?.id ? 'on' : '' }, el('button', { className: 'c', textContent: c.title, onclick() { side(false); if (c.id !== cur?.id) open(c); } }), el('button', { className: 'ic', textContent: '×', 'aria-label': 'حذف ' + c.title, onclick() { del(c); } }))), ...(r.length ? [] : [el('p', { className: 'dim', textContent: q ? 'لا توجد نتيجة.' : 'لا توجد محادثات بعد.' })]));
  const l = S.chats[0]; $('last').hidden = !l; if (l) $('last').replaceChildren(...stopBox(l, async () => { await open(l); resume(l); })); }
const resume = c => { if (!busy && cur?.id === c.id) ask(c.next ? 'نكمل من حيث توقفنا: ' + c.next : 'وين توقفنا؟ كمّل من هناك.'); };
const leave = () => { opening++; conn?.cancel().catch(() => {}); conn = null; busy = false; if (self.speechSynthesis) speechSynthesis.cancel(); };
function home() { leave(); cur = null; turns = []; $('home').hidden = false; $('talk').hidden = true; head(); list(); btn(); side(false); $('log').scrollTop = 0; }
async function open(c, keep) {
  const was = busy; leave(); const k = opening; cur = c; if (keep && was) { busy = true; btn(); } if (!keep) { turns = []; $('talk').replaceChildren(el('p', { className: 'dim', textContent: 'أفتح المحادثة…' })); } $('home').hidden = true; $('talk').hidden = false; head(); list();
  let r; try { r = await J('chats/' + c.id); } catch (e) { if (k === opening) { $('talk').replaceChildren(el('p', { className: 'err', textContent: e.message })); setTimeout(() => { if (k === opening) open(c, true); }, 4000); } return; }
  if (k !== opening) return; busy = false; cur = r.chat; turns = r.turns; setMode(turns.at(-1)?.mode === 'code' ? 'code' : 'chat'); $('talk').replaceChildren(...turns.map(node)); turns.forEach(paint);
  if (r.live) { const t = turns.at(-1); busy = true; if (!was) since = Date.now(); label(t); btn(); api(`chats/${c.id}/live`).then(x => follow(x, t)).catch(() => setTimeout(() => { if (k === opening) open(c, true); }, 800)); }
  else if (cur.stopped && !keep) $('talk').append(el('div', { className: 'stop' }, ...stopBox(cur, () => resume(cur))));
  head(); btn(); down(); }
function del(c) { dlg('حذف المحادثة', el('p', { textContent: `ستُحذف «${c.title}» نهائياً ولا يمكن استرجاعها.` }), el('div', { className: 'btns' }, el('button', { className: 'go', textContent: 'احذفها', async onclick() { try { await J('chats/' + c.id, null, 'DELETE'); } catch (e) { return flash(this, e.message); } $('dlg').close(); S.chats = S.chats.filter(x => x.id !== c.id); cur?.id === c.id ? home() : list(); } }), el('button', { className: 'ln', textContent: 'إلغاء', onclick() { $('dlg').close(); } }))); }
$('title').onclick = () => { if (!cur) return; const i = el('input', { id: 'rename', value: cur.title, maxLength: 80, 'aria-label': 'اسم المحادثة' }); dlg('اسم المحادثة', i, el('div', { className: 'btns' }, el('button', { className: 'go', textContent: 'حفظ', async onclick() { const v = i.value.trim(); if (!v) return; try { await J('chats/' + cur.id, { title: v }, 'PATCH'); } catch (e) { return flash(this, e.message); } cur.title = v; const x = S.chats.find(x => x.id === cur.id); if (x) x.title = v; head(); list(); $('dlg').close(); } }))); };
$('bExp').onclick = () => saveFile('محادثة.md', '# ' + (cur?.title || '') + '\n\n' + turns.map(t => `## أنت\n${t.u}\n\n## رفيق\n${t.a}\n${(t.src || []).map((s, i) => `\n[${i + 1}] ${s.title}: ${s.url}`).join('')}`).join('\n\n'));

/* ---------- الذاكرة والمكتبة والمهارات ---------- */
$('bMem').onclick = async function f() { side(false); try { S.memory = (await J('state')).memory; } catch {} const i = el('input', { id: 'fact', placeholder: 'أضف معلومة أتذكرها عنك', 'aria-label': 'معلومة جديدة' }), add = async () => { if (i.value.trim()) { await J('memory', { t: i.value.trim() }).catch(() => {}); f(); } }; i.onkeydown = e => { if (e.key === 'Enter') add(); };
  dlg('ما أتذكره عنك', el('p', { className: 'dim', textContent: 'تُستعمل في كل محادثاتك وتبقى على خادمك.' }), i, el('div', { className: 'btns' }, el('button', { className: 'go', textContent: 'إضافة', onclick: add })), el('ul', {}, ...S.memory.map(m => el('li', {}, el('div', { textContent: m.t, dir: 'auto' }), el('button', { textContent: 'حذف', async onclick() { await J('memory/' + m.id, null, 'DELETE').catch(() => {}); f(); } }))))); };
$('bLib').onclick = async function f() { side(false); try { S.docs = (await J('state')).docs; } catch {} const st = el('p', { className: 'dim', role: 'status' }), i = el('input', { type: 'file', multiple: true, hidden: true, async onchange() { for (const x of [...this.files]) { st.textContent = 'أقرأ وأفهرس: ' + x.name; try { const r = await readFile(x); if (!r.text.trim() || r.imgs.length) throw Error('المكتبة للملفات النصية'); await J('docs', { name: x.name, text: r.text }); } catch (e) { st.textContent = x.name + ': ' + e.message; await new Promise(r => setTimeout(r, 2500)); } } f(); } });
  dlg('المكتبة', el('p', { className: 'dim', textContent: 'كتبك وملفاتك الدائمة. يرجع إليها رفيق في أي محادثة.' }), i, el('div', { className: 'btns' }, el('button', { className: 'go', textContent: 'إضافة ملفات', onclick: () => i.click() })), st, el('ul', {}, ...S.docs.map(d => el('li', {}, el('div', {}, el('bdi', { textContent: d.name }), el('div', { className: 'dim', textContent: Math.ceil(d.size / 1000) + ' ألف حرف' })), el('button', { textContent: 'حذف', async onclick() { await J('docs/' + d.id, null, 'DELETE').catch(() => {}); f(); } }))))); };
$('bSk').onclick = () => { side(false); dlg('المهارات', el('ul', {}, ...S.skills.map(s => el('li', {}, el('div', {}, el('b', { textContent: s.n }), el('div', { className: 'dim', textContent: s.d })), el('button', { className: 'ln', textContent: 'استعمل', onclick() { skill = s; setMode(s.m); drawAtt(); $('dlg').close(); $('q').focus(); } }))))); };

/* ---------- الإعدادات ---------- */
let poll = 0;
function fast(a, alertIn) { // العقل السريع: نماذج مفتوحة كبيرة عبر الإنترنت
  const on = a.brain !== 'local', save = async (b, o) => { b.disabled = true; try { await J('admin/brain', o); await refresh(); settings(); } catch (e) { alertIn(e.message); $('dlg').scrollTop = 0; b.disabled = false; } };
  const out = [el('h3', { textContent: 'العقل السريع' }), el('p', { className: 'dim', textContent: on ? `يعمل الآن: ${a.onlineModel} عبر ${a.providers.find(p => p.id === a.brain).name}. رسائلك وملفاتك تُرسل إليهم للإجابة.` : 'نموذج مفتوح كبير على أجهزة سريعة، بمفتاح مجاني محدود. أذكى وأسرع بكثير من العقل المحلي على جهاز ضعيف، لكن رسائلك وملفاتك تُرسل إلى الشركة.' })];
  if (on) { if (a.online.length) out.push(el('label', { htmlFor: 'on', textContent: 'النموذج' }), el('select', { id: 'on', onchange() { save(this, { id: a.brain, model: this.value }); } }, ...a.online.map(m => el('option', { value: m.name, textContent: m.name, selected: m.name === a.onlineModel }))));
    out.push(el('div', { className: 'btns' }, el('button', { className: 'ln', textContent: 'ارجع للعقل المحلي', onclick() { save(this, { id: 'local' }); } }), el('button', { className: 'ln', textContent: 'احذف المفتاح', async onclick() { await J('admin/brain/' + a.brain, null, 'DELETE').catch(e => alertIn(e.message)); await refresh(); settings(); } }))); return out; }
  const key = el('input', { id: 'bkey', type: 'password', dir: 'ltr', placeholder: 'الصق المفتاح هنا', 'aria-label': 'المفتاح', autocomplete: 'off' }), link = el('a', { target: '_blank', rel: 'noopener noreferrer', style: 'color:var(--act)' }), pick = el('select', { id: 'bp', 'aria-label': 'الشركة', onchange: () => show() }, ...a.providers.map(p => el('option', { value: p.id, textContent: p.name })));
  const show = () => { const p = a.providers.find(p => p.id === pick.value); link.href = p.site; link.textContent = 'أنشئ مفتاحاً مجانياً من ' + p.name; key.placeholder = p.saved ? 'المفتاح محفوظ' : 'الصق المفتاح هنا'; }; show();
  out.push(pick, el('p', {}, link), key, el('div', { className: 'btns' }, el('button', { className: 'go', textContent: 'تشغيل العقل السريع', onclick() { save(this, { id: pick.value, key: key.value.trim() }); } }))); return out; }
async function settings() {
  side(false); clearTimeout(poll); const out = el('button', { className: 'ln', textContent: 'تسجيل الخروج', async onclick() { await J('logout', {}).catch(() => {}); location.reload(); } });
  if (!me.admin) return dlg('الإعدادات', el('p', { textContent: 'حسابك: ' + me.name }), el('p', { className: 'dim', textContent: 'النموذج: ' + (S.brain || 'لا يوجد') }), out);
  let a; try { a = await J('admin'); } catch (e) { return dlg('الإعدادات', el('p', { className: 'err', textContent: e.message }), out); }
  const set = o => J('admin/set', o).then(refresh), pull = async m => { try { await J('admin/pull', { model: m }); settings(); } catch (e) { alertIn(e.message); } }, msg = el('p', { className: 'err', role: 'alert' }), alertIn = s => msg.textContent = s;
  const have = m => a.models.some(x => x.name === m || x.name === m + ':latest'), row = (m, note, best) => { const p = a.pulls[m]; return el('li', {}, el('div', {}, el('bdi', { textContent: m }), best ? el('b', { textContent: ' يناسب جهازك' }) : null, el('div', { className: 'dim', textContent: note }), p?.busy ? el('div', { className: 'bar' }, el('i', { style: `width:${p.pct}%` })) : null, p?.err ? el('div', { className: 'err', textContent: p.err }) : null), have(m) ? el('span', { className: 'dim', textContent: 'موجود' }) : p?.busy ? el('span', { textContent: p.pct + '%' }) : el('button', { className: best ? 'go' : 'ln', textContent: 'تنزيل', onclick: () => pull(m) })); };
  const sel = (id, k, empty) => el('select', { id, onchange() { set({ [k]: this.value }).catch(e => alertIn(e.message)); } }, el('option', { value: '', textContent: empty }), ...a.models.filter(m => !/embed/i.test(m.name)).map(m => el('option', { value: m.name, textContent: m.name, selected: a.set[k] === m.name })));
  const other = el('input', { id: 'om', placeholder: 'اسم نموذج آخر من مكتبة Ollama', 'aria-label': 'اسم نموذج آخر', dir: 'ltr' }), ctx = el('input', { id: 'ctx', type: 'number', value: a.set.ctx, min: 4096, step: 1024 }), day = el('input', { id: 'day', type: 'number', value: a.set.daily, min: 0 }), un = el('input', { id: 'un', placeholder: 'الاسم', 'aria-label': 'اسم المستخدم الجديد', autocomplete: 'off' }), up_ = el('input', { id: 'upw', type: 'password', placeholder: 'كلمة مرور أولية', 'aria-label': 'كلمة مرور أولية', autocomplete: 'new-password' });
  dlg('الإعدادات', msg, a.err ? el('p', { className: 'err', textContent: a.err }) : null,
    ...fast(a, alertIn),
    ...(a.kind === 'ollama' ? [el('h3', { textContent: 'العقل المحلي' }), el('ul', {}, ...a.suggest.map(m => row(m.model, `${m.note}. الحجم ${m.size}، والذاكرة ${m.ram}GB`, m.best)), row(a.set.embed || 'qwen3-embedding:0.6b', 'فهرسة المكتبة والملفات الطويلة. الحجم 0.6 GB'), ...Object.keys(a.pulls).filter(m => a.pulls[m].busy && m !== a.set.embed && !a.suggest.some(s => s.model === m)).map(m => row(m, ''))), other, el('div', { className: 'btns' }, el('button', { className: 'ln', textContent: 'تنزيل هذا النموذج', onclick: () => other.value.trim() && pull(other.value.trim()) }))] : []),
    el('label', { htmlFor: 'sm', textContent: 'النموذج الأساسي' }), sel('sm', 'model', 'أول نموذج موجود'), el('label', { htmlFor: 'sc', textContent: 'نموذج البرمجة' }), sel('sc', 'model_code', 'نفس الأساسي'),
    el('label', { htmlFor: 'ctx', textContent: 'حجم السياق (أكبر = يتذكر أكثر ويحتاج ذاكرة أكثر)' }), ctx, el('div', { className: 'btns' }, el('button', { className: 'ln', textContent: 'حفظ حجم السياق', onclick() { set({ ctx: ctx.value }).then(() => flash(this, 'حُفظ'), e => alertIn(e.message)); } })),
    el('p', { className: 'dim', textContent: `البحث: ${a.features.searx ? 'الويب كله' : 'ويكيبيديا فقط (شغّل SearXNG للويب كله)'}. تشغيل بايثون: ${a.features.runner ? 'مفعّل' : 'غير مفعّل'}.` }),
    el('h3', { textContent: 'المستخدمون' }), el('label', {}, el('input', { type: 'checkbox', id: 'sg', style: 'width:22px;min-height:22px;vertical-align:middle', checked: a.set.signup === '1', onchange() { set({ signup: this.checked ? 1 : 0 }).catch(e => alertIn(e.message)); } }), ' السماح لأي شخص بإنشاء حساب'), el('label', { htmlFor: 'day', textContent: 'حد الرسائل اليومي لكل مستخدم (0 = بلا حد)' }), day, el('div', { className: 'btns' }, el('button', { className: 'ln', textContent: 'حفظ الحد', onclick() { set({ daily: day.value || 0 }).then(() => flash(this, 'حُفظ'), e => alertIn(e.message)); } })),
    el('ul', {}, ...a.users.map(u => el('li', {}, el('div', { textContent: u.name + (u.admin ? ' (مدير)' : '') }), u.admin ? null : el('button', { textContent: 'حذف', async onclick() { if (this.dataset.sure) { await J('admin/users/' + u.id, null, 'DELETE').catch(e => alertIn(e.message)); settings(); } else { this.dataset.sure = 1; this.textContent = 'تأكيد حذف كل بياناته'; } } })))), un, el('div', { style: 'height:8px' }), up_, el('div', { className: 'btns' }, el('button', { className: 'ln', textContent: 'إضافة مستخدم', async onclick() { try { await J('admin/users', { name: un.value, password: up_.value }); settings(); } catch (e) { alertIn(e.message); } } }), out));
  if (Object.values(a.pulls).some(p => p.busy)) poll = setTimeout(async function tick() { if (!$('dlg').open || $('dT').textContent !== 'الإعدادات') return; if ($('dB').contains(document.activeElement) && /INPUT|SELECT/.test(document.activeElement.tagName)) { poll = setTimeout(tick, 2000); return; } const y = $('dlg').scrollTop; await settings(); $('dlg').scrollTop = y; }, 2000); else if (!S.brain && a.models.length) refresh(); }
$('bSet').onclick = settings;

/* ---------- الإدخال ---------- */
function setMode(m) { mode = m; $('modes').replaceChildren(...MODES.map(([k, n]) => el('button', { textContent: n, 'aria-pressed': String(k === mode), onclick() { setMode(k); } }))); $('q').placeholder = { chat: 'اكتب طلبك', web: 'عن ماذا أبحث؟', deep: 'سؤال يحتاج عدة مصادر', math: 'اكتب المسألة أو صوّرها', code: 'صف التطبيق أو الصق الكود' }[m]; }
const ARROW = $('send').innerHTML;
function btn() { $('send').innerHTML = busy ? '<svg viewBox="0 0 24 24"><rect x="7" y="7" width="10" height="10" fill="currentColor"/></svg>' : ARROW; $('send').setAttribute('aria-label', busy ? 'إيقاف' : 'إرسال'); $('send').disabled = !busy && att.some(a => a.busy); }
const grow = () => { const q = $('q'); q.style.height = 'auto'; q.style.height = Math.min(180, q.scrollHeight) + 'px'; };
$('q').oninput = () => { grow(); LS.set('rafiq-draft', $('q').value); };
$('q').onkeydown = e => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && matchMedia('(pointer:fine)').matches) { e.preventDefault(); if (!busy && !$('send').disabled) ask($('q').value); } };
$('send').onclick = () => busy ? halt() : ask($('q').value);
$('new').onclick = () => { home(); setMode('chat'); $('q').focus(); }; $('find').oninput = list;
$('start').append(...START.map(([a, b, m, p]) => el('li', {}, el('button', { onclick() { if (m === 'file') return $('file').click(); setMode(m); $('q').value = p; grow(); $('q').focus(); } }, el('b', { textContent: a }), el('span', { className: 'dim', textContent: b })))));
$('q').value = LS.get('rafiq-draft') || ''; grow(); setMode('chat'); gate();
}
