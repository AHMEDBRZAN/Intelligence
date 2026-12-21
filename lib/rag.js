// المكتبة: تقطيع المستندات، فهرستها، واسترجاع المقاطع المناسبة للسؤال
import { all, run, get } from './db.js';
import { embed } from './llm.js';

export const norm = s => s.normalize('NFKC').toLowerCase().replace(/[\u064b-\u065f\u0670\u0640]/g, '').replace(/[أإآٱ]/g, 'ا').replace(/ة/g, 'ه').replace(/ى/g, 'ي');
const words = s => (norm(s).match(/[\p{L}\p{N}]+/gu) || []).map(w => w.length > 4 ? w.replace(/^(وال|بال|كال|فال|ال|لل)/, '') : w).filter(w => w.length > 1);

export function split(text, size = 1100) {
  const out = []; let b = '';
  for (let p of text.split(/\n+/)) {
    while (p.length > size) { if (b) { out.push(b); b = ''; } let k = p.lastIndexOf(' ', size); if (k < size / 2) k = size; out.push(p.slice(0, k)); p = p.slice(k); }
    if (b.length + p.length > size) { out.push(b); b = b.slice(-150).replace(/^\S*\s/, '') + '\n'; }
    b += p + '\n';
  }
  if (b.trim()) out.push(b);
  return out.map(x => x.trim()).filter(Boolean);
}

export async function index(doc, step, signal) {
  if (get('SELECT 1 AS x FROM chunks WHERE doc=?', doc)) return;
  const parts = split(get('SELECT text FROM docs WHERE id=?', doc)?.text || '');
  const vecs = []; let ok = true;
  for (let i = 0; i < parts.length && ok; i += 16) {
    step?.(`أفهرس المستند ${Math.min(100, Math.round(100 * i / parts.length))}%`);
    const r = await embed(parts.slice(i, i + 16), signal); if (!r) ok = false; else for (const v of r.vecs) vecs.push([r.model, v]);
  }
  if (!get('SELECT 1 AS x FROM docs WHERE id=?', doc)) return;
  run('BEGIN');
  try { parts.forEach((t, i) => run('INSERT INTO chunks VALUES(?,?,?,?,?)', doc, i, t, ok ? vecs[i][0] : null, ok ? Buffer.from(vecs[i][1].buffer) : null)); run('COMMIT'); } catch (e) { run('ROLLBACK'); throw e; }
}

const cos = (a, b) => { let d = 0, x = 0, y = 0; for (let i = 0; i < a.length; i++) { d += a[i] * b[i]; x += a[i] * a[i]; y += b[i] * b[i]; } return d / (Math.sqrt(x * y) || 1); };
/** بحث هجين: معنى + كلمات، يؤخذ من كل قائمة بالتناوب */
export async function search(docs, q, k = 6, signal) {
  if (!docs.length) return [];
  const rows = docs.flatMap(d => all('SELECT c.rowid AS id, c.i, c.text, c.model, c.vec, d.name FROM chunks c JOIN docs d ON d.id=c.doc WHERE c.doc=?', d));
  if (!rows.length) return [];
  const qw = [...new Set(words(q))], sets = rows.map(r => { const m = new Map(); for (const w of words(r.text)) m.set(w, (m.get(w) || 0) + 1); return m; });
  const idf = new Map(qw.map(w => [w, Math.log(1 + rows.length / (1 + sets.filter(s => s.has(w)).length))]));
  const kw = rows.map((r, i) => [r, qw.reduce((s, w) => s + (sets[i].has(w) ? idf.get(w) * (1 + Math.log(sets[i].get(w))) : 0), 0)]).filter(x => x[1] > 0).sort((a, b) => b[1] - a[1]);
  const lists = [kw.filter(x => x[1] > kw[0][1] * 0.3)];
  if (rows.some(r => r.vec)) {
    const e = await embed([q], signal);
    if (e) lists.push(rows.filter(r => r.vec && r.model === e.model && r.vec.byteLength === e.vecs[0].byteLength).map(r => [r, cos(e.vecs[0], new Float32Array(new Uint8Array(r.vec).buffer))]).sort((a, b) => b[1] - a[1]));
  }
  const out = new Set(); for (let i = 0; i < k && out.size < k; i++) for (const l of lists) if (l[i] && out.size < k) out.add(l[i][0]);
  return [...out].map(r => ({ name: r.name, i: r.i, text: r.text }));
}
