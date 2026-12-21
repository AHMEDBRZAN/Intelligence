// قراءة الملفات داخل المتصفح: تتحول إلى نص (أو صور) قبل الإرسال
(() => {
const lib = (src, g) => self[g] ? Promise.resolve(self[g]) : new Promise((r, j) => { const s = document.createElement('script'); s.src = src; s.onload = () => r(self[g]); s.onerror = () => j(Error('تعذّر تحميل قارئ الملف')); document.head.append(s); });
const canvas = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.round(w), height: Math.round(h) });
const b64 = c => c.toDataURL('image/jpeg', .85).split(',')[1];
const fit = (src, w, h, max) => { const k = Math.min(1, max / Math.max(w, h)), c = canvas(w * k, h * k), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(src, 0, 0, c.width, c.height); return b64(c); };
const xml = s => new DOMParser().parseFromString(s, 'text/xml');
const plain = b => { const u = new Uint8Array(b); if (u[0] === 0xff && u[1] === 0xfe) return new TextDecoder('utf-16le').decode(u); try { const s = new TextDecoder('utf-8', { fatal: true }).decode(u); if (!s.slice(0, 4000).includes('\0')) return s; } catch { if (!u.subarray(0, 4000).includes(0)) return new TextDecoder('windows-1256').decode(u); } return null; };
async function video(f) {
  const v = Object.assign(document.createElement('video'), { muted: true, playsInline: true, preload: 'auto' }), u = URL.createObjectURL(f);
  const wait = e => new Promise((r, j) => { const t = setTimeout(() => j(Error('تعذّر فتح الفيديو')), 15000); v.addEventListener(e, () => { clearTimeout(t); r(); }, { once: true }); v.addEventListener('error', () => { clearTimeout(t); j(Error('صيغة الفيديو غير مدعومة في متصفحك')); }, { once: true }); });
  try { const m = wait('loadeddata'); v.src = u; v.load(); await m; const o = []; for (let i = 0; i < 5; i++) { const s = wait('seeked'); v.currentTime = Math.max(.05, v.duration * (i + .5) / 5); await s; o.push(fit(v, v.videoWidth, v.videoHeight, 900)); } return { imgs: o, note: 'لقطات بلا صوت', text: `[فيديو مدته ${Math.round(v.duration)} ثانية؛ المرفق 5 لقطات منه بالترتيب بلا صوت]` }; } finally { URL.revokeObjectURL(u); } }
async function pdf(f) {
  const P = await import('/vendor/pdf.mjs'); P.GlobalWorkerOptions.workerSrc = '/vendor/pdf.worker.mjs';
  const d = await P.getDocument({ data: await f.arrayBuffer(), isEvalSupported: false }).promise, o = []; let n = 0;
  for (let i = 1; i <= d.numPages; i++) { const t = (await (await d.getPage(i)).getTextContent()).items.map(k => k.str + (k.hasEOL ? '\n' : '')).join('').normalize('NFKC'); n += t.trim().length; o.push(`--- صفحة ${i} ---\n${t}`); }
  if (n >= 40 * d.numPages) return { text: o.join('\n'), imgs: [] };
  const m = Math.min(d.numPages, 6), imgs = []; for (let i = 1; i <= m; i++) { const p = await d.getPage(i), b = p.getViewport({ scale: 1 }), w = p.getViewport({ scale: 1400 / Math.max(b.width, b.height) }), c = canvas(w.width, w.height); await p.render({ canvas: c, canvasContext: c.getContext('2d'), viewport: w }).promise; imgs.push(b64(c)); }
  return { imgs, note: `ممسوح ضوئياً، أول ${m} من ${d.numPages}`, text: `[PDF ممسوح ضوئياً من ${d.numPages} صفحة؛ أول ${m} صفحات مرفقة صوراً]\n` + (n ? o.join('\n') : '') }; }
function docx(D) {
  const para = p => [...p.getElementsByTagName('*')].map(e => e.nodeName === 'w:t' ? e.textContent : e.nodeName === 'w:tab' ? '\t' : e.nodeName === 'w:br' ? '\n' : '').join('');
  const walk = n => [...n.children].map(e => e.nodeName === 'w:p' ? para(e) : e.nodeName === 'w:tbl' ? [...e.getElementsByTagName('w:tr')].map(r => [...r.children].filter(c => c.nodeName === 'w:tc').map(c => walk(c).replace(/\n/g, ' ')).join(' | ')).join('\n') : e.nodeName === 'w:sdt' ? walk(e.getElementsByTagName('w:sdtContent')[0] || e) : '').join('\n');
  return walk(D.getElementsByTagName('w:body')[0]); }
async function xlsx(z) {
  const rd = async n => z.file(n) ? xml(await z.file(n).async('string')) : null, T = (e, n) => [...(e?.getElementsByTagName(n) || [])];
  const ss = T(await rd('xl/sharedStrings.xml'), 'si').map(s => T(s, 't').filter(t => t.parentNode.nodeName !== 'rPh').map(t => t.textContent).join('')), st = await rd('xl/styles.xml'), wb = await rd('xl/workbook.xml');
  const fm = new Map(T(st, 'numFmt').map(f => [f.getAttribute('numFmtId'), f.getAttribute('formatCode')])), xf = T(T(st, 'cellXfs')[0], 'xf').map(x => { const id = x.getAttribute('numFmtId'), c = (fm.get(id) || '').replace(/"[^"]*"|\[[^\]]*\]|\\./g, ''); return (+id >= 14 && +id <= 22) || /[dyh]/i.test(c); });
  const rel = new Map(T(await rd('xl/_rels/workbook.xml.rels'), 'Relationship').map(r => [r.getAttribute('Id'), r.getAttribute('Target')])), base = T(wb, 'workbookPr')[0]?.getAttribute('date1904') === '1' ? 24107 : 25569, o = [];
  for (const s of T(wb, 'sheet')) { const t = rel.get(s.getAttribute('r:id')) || '', D = await rd(t[0] === '/' ? t.slice(1) : 'xl/' + t); if (!D) continue; o.push(`--- ورقة ${s.getAttribute('name')} ---`);
    for (const r of T(D, 'row')) { const row = []; for (const c of T(r, 'c')) { const ref = (c.getAttribute('r') || '').replace(/\d/g, ''), i = ref ? [...ref].reduce((a, h) => a * 26 + h.charCodeAt(0) - 64, 0) - 1 : row.length, k = c.getAttribute('t'); let v = k === 'inlineStr' ? T(c, 't').map(t => t.textContent).join('') : T(c, 'v')[0]?.textContent ?? ''; if (k === 's') v = ss[+v] ?? ''; else if (k === 'b') v = v === '1' ? 'TRUE' : 'FALSE'; else if ((!k || k === 'n') && v !== '' && xf[+c.getAttribute('s')]) { const x = new Date(Math.round((+v - base) * 864e5)); if (!isNaN(x)) v = x.toISOString().replace('T00:00:00.000Z', '').replace(/T(\d\d:\d\d).*/, ' $1'); } row[i] = /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; } if (row.some(Boolean)) o.push(Array.from(row, x => x ?? '').join(',')); } }
  return o.join('\n'); }
self.readFile = async f => {
  const x = (f.name.split('.').pop() || '').toLowerCase(), r = { name: f.name, text: '', imgs: [], note: '' }, isV = /^video/.test(f.type) || /^(mp4|mov|webm)$/.test(x);
  if (f.size > 80e6 && !isV) throw Error('أكبر من 80 ميغابايت');
  if (/^image\//.test(f.type) && x !== 'svg') { const b = await createImageBitmap(f).catch(() => { throw Error('صيغة الصورة غير مدعومة، حوّلها إلى JPG'); }); r.imgs = [fit(b, b.width, b.height, 1400)]; return r; }
  if (isV) return Object.assign(r, await video(f));
  if (/^audio/.test(f.type)) throw Error('الصوت غير مدعوم بعد');
  if (x === 'pdf') return Object.assign(r, await pdf(f));
  if (/^(xls|xlsb|doc|ppt)$/.test(x)) throw Error('صيغة قديمة، احفظه بصيغة ' + { xls: 'xlsx', xlsb: 'xlsx', doc: 'docx', ppt: 'pptx' }[x]);
  if (/^(docx|xlsx|xlsm|pptx|odt|ods|odp|zip|epub)$/.test(x)) {
    const z = await (await lib('/vendor/jszip.js', 'JSZip')).loadAsync(await f.arrayBuffer()), N = Object.keys(z.files).filter(n => !z.files[n].dir), el = (d, re) => [...d.getElementsByTagName('*')].filter(e => re.test(e.nodeName)).map(e => e.textContent).join('\n');
    if (x === 'docx') r.text = docx(xml(await z.file('word/document.xml').async('string')));
    else if (/^xls/.test(x)) r.text = await xlsx(z);
    else if (x === 'pptx') { const s = N.filter(n => /^ppt\/slides\/slide\d+\.xml$/.test(n)).sort((a, b) => a.match(/\d+/) - b.match(/\d+/)), o = []; for (const [i, n] of s.entries()) o.push(`--- شريحة ${i + 1} ---\n` + el(xml(await z.file(n).async('string')), /^a:t$/)); r.text = o.join('\n'); }
    else if (x[0] === 'o') r.text = el(xml(await z.file('content.xml').async('string')), /^text:(p|h)$/);
    else { let len = 0; const o = ['محتويات الأرشيف:\n' + N.slice(0, 500).join('\n')]; for (const n of N) { if (len > 1.5e6) break; if (/(^|\/)(node_modules|\.git|dist|build|__MACOSX)\//.test(n) || /\.(png|jpe?g|gif|webp|ico|woff2?|ttf|mp[34]|pdf|lock|exe|dll|zip)$/i.test(n) || (z.files[n]._data?.uncompressedSize || 0) > 6e5) continue; const t = plain(await z.file(n).async('arraybuffer')); if (t == null) continue; const s = x === 'epub' && /x?html?$/i.test(n) ? new DOMParser().parseFromString(t, 'text/html').body.textContent : t; o.push(`--- ملف ${n} ---\n${s}`); len += s.length; } r.text = o.join('\n'); }
    return r; }
  const t = plain(await f.arrayBuffer()); if (t == null) throw Error('صيغة غير مدعومة');
  r.text = x === 'rtf' ? t.replace(/\\u(-?\d+)\s?\??/g, (m, n) => String.fromCharCode((+n + 65536) % 65536)).replace(/\\'[0-9a-f]{2}|\\[a-z]+-?\d* ?|[{}]/gi, '') : t; return r; };
self.loadZip = () => lib('/vendor/jszip.js', 'JSZip');
})();
