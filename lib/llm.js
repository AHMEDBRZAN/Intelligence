// الاتصال بعقل النظام: Ollama على جهازك، أو أي خادم متوافق مع واجهة OpenAI (مثل llama.cpp وvLLM)
import { totalmem } from 'node:os';
import { setting } from './db.js';

// العقل المحلي من متغيرات البيئة، والعقل السريع يختاره المدير من الإعدادات
const LOCAL = { id: 'local', kind: process.env.LLM_KIND || 'ollama', url: (process.env.LLM_URL || 'http://127.0.0.1:11434').replace(/\/+$/, ''), key: process.env.LLM_KEY || '' };
export const PROVIDERS = {
  groq: { name: 'Groq', url: process.env.GROQ_URL || 'https://api.groq.com/openai', model: 'openai/gpt-oss-120b', small: 'openai/gpt-oss-20b', ctx: 7000, site: 'https://console.groq.com/keys' },
  openrouter: { name: 'OpenRouter', url: 'https://openrouter.ai/api', model: 'openai/gpt-oss-120b:free', ctx: 32000, site: 'https://openrouter.ai/settings/keys' } };
export const brain = () => { const p = PROVIDERS[setting('provider')], key = setting('key_' + setting('provider')); return p && key ? { id: setting('provider'), kind: 'openai', key, ...p } : LOCAL; };
export const isLocal = () => brain() === LOCAL, hasOllama = LOCAL.kind === 'ollama';
const RAM = totalmem() / 2 ** 30;
// جهاز ضعيف: نقيس سرعة الكتابة الفعلية، وقبل أول قياس نحكم من الذاكرة
let speed = 0;
export const slow = () => isLocal() && (speed ? speed < 8 : hasOllama && RAM < 10);

export const EMBED = () => setting('embed', 'qwen3-embedding:0.6b');
export const ctxSize = () => brain().ctx || Math.max(4096, +setting('ctx', RAM > 28 ? 32768 : RAM > 14 ? 16384 : 8192));
export const SUGGEST = [
  { model: 'qwen3.5:4b', size: '3.3 GB', ram: 8, note: 'للأجهزة العادية: محادثة وأسئلة وملفات وصور' },
  { model: 'qwen3.5:9b', size: '6.6 GB', ram: 16, note: 'أذكى بوضوح: برمجة متوسطة وحل مسائل' },
  { model: 'qwen3.8:27b', size: '18 GB', ram: 32, note: 'الأقوى هنا: برمجة وأنظمة كبيرة، ويفضَّل كرت شاشة 24GB' },
].map(m => ({ ...m, best: false }));
{ let b = SUGGEST[0]; for (const m of SUGGEST) if (RAM > m.ram * 0.9) b = m; b.best = true; }

export class LlmError extends Error { constructor(code, msg) { super(msg); this.code = code; } }
const call = async (path, body, signal, to = brain()) => {
  let r; const URL_ = to.url, HEAD = { 'content-type': 'application/json', ...(to.key ? { authorization: 'Bearer ' + to.key } : {}) };
  try { r = await fetch(URL_ + path, body ? { method: 'POST', headers: HEAD, body: JSON.stringify(body), signal } : { headers: HEAD, signal }); }
  catch (e) { if (signal?.aborted && e.name !== 'TimeoutError') throw e; throw new LlmError('offline', to === LOCAL ? 'عقل النظام غير متصل. تأكد أن Ollama يعمل.' : 'تعذّر الاتصال بـ ' + to.name + '.'); }
  if (!r.ok) {
    const t = (await r.text()).slice(0, 400);
    if (to !== LOCAL) {
      if (r.status === 401 || r.status === 403) throw new LlmError('key', 'مفتاح ' + to.name + ' غير مقبول. راجعه في الإعدادات.');
      if (r.status === 429) { const w = +r.headers.get('retry-after'); throw new LlmError('limit', 'وصلت الحد المجاني عند ' + to.name + '. ' + (w > 0 ? 'جرّب بعد ' + (w < 90 ? Math.ceil(w) + ' ثانية.' : Math.ceil(w / 60) + ' دقيقة.') : 'جرّب بعد دقيقة.')); }
      if (r.status === 413) throw new LlmError('big', 'الطلب أكبر من الحد المجاني عند ' + to.name + '. قصّره، أو ابدأ محادثة جديدة، أو استعمل العقل المحلي.');
      if (r.status === 400 && /tool/i.test(t)) throw new LlmError('tools', 'تعثّر النموذج في استعمال أداة. أعد المحاولة.');
    }
    if (r.status === 404) throw new LlmError('no_model', 'النموذج المختار غير منزَّل. نزّله من الإعدادات.');
    if (/memory/i.test(t)) throw new LlmError('memory', 'ذاكرة الجهاز لا تكفي هذا النموذج. اختر نموذجاً أصغر من الإعدادات.');
    throw new LlmError('model', 'رفض النموذج الطلب: ' + t);
  }
  return r;
};

export async function models(to = brain()) {
  if (to.kind === 'ollama') return (await (await call('/api/tags', null, AbortSignal.timeout(8000), to)).json()).models.map(m => ({ name: m.name, size: m.size }));
  return (await (await call('/v1/models', null, AbortSignal.timeout(12000), to)).json()).data.map(m => ({ name: m.id, vision: m.architecture?.input_modalities?.includes('image') || false })).filter(m => !/whisper|tts|guard|orpheus|safeguard/i.test(m.name));
}
export const localModels = () => models(LOCAL);
export async function testKey(id, key) { const p = PROVIDERS[id]; await call('/v1/chat/completions', { model: p.model, messages: [{ role: 'user', content: 'hi' }], max_tokens: 5 }, AbortSignal.timeout(20000), { id, kind: 'openai', key, ...p }); }
const isEmbed = n => /embed|bge-|minilm/i.test(n);
export async function pick(mode) {
  const b = brain(); if (b !== LOCAL) return mode === 'note' && b.small ? b.small : setting('model_' + b.id) || b.model;
  const code = mode === 'code' && setting('model_code'), main = setting('model');
  if (code || main) return code || main;
  const m = (await models()).find(x => !isEmbed(x.name));
  if (!m) throw new LlmError('no_model', 'لا يوجد عقل منزَّل بعد. نزّل نموذجاً من الإعدادات.');
  return m.name;
}
const capCache = new Map();
export async function caps(model) {
  if (!isLocal()) { if (!capCache.has(model)) { const m = (await models().catch(() => [])).find(m => m.name === model); if (!m) return { tools: true, vision: false, thinking: false }; capCache.set(model, { tools: true, vision: m.vision, thinking: false }); } return capCache.get(model); }
  if (LOCAL.kind !== 'ollama') return { tools: process.env.LLM_TOOLS !== '0', vision: process.env.LLM_VISION === '1', thinking: false };
  if (!capCache.has(model)) {
    const c = (await (await call('/api/show', { model })).json()).capabilities || [];
    capCache.set(model, { tools: c.includes('tools'), vision: c.includes('vision'), thinking: c.includes('thinking') });
  }
  return capCache.get(model);
}

async function* lines(body) {
  const d = new TextDecoder(); let b = '';
  for await (const c of body) { b += d.decode(c, { stream: true }); let i; while ((i = b.indexOf('\n')) >= 0) { const l = b.slice(0, i).trim(); b = b.slice(i + 1); if (l) yield l; } }
  if (b.trim()) yield b.trim();
}

/** محادثة واحدة. يعيد {text, thinking, calls:[{id,name,args}], cut} */
export async function chat({ model, messages, tools, think, format, onText, onThink, signal, temperature, maxTokens }) {
  const out = { text: '', thinking: '', calls: [], cut: false };
  if (brain().kind === 'ollama') {
    const c = await caps(model);
    const body = {
      model, stream: true, keep_alive: '30m',
      messages: messages.map(m => ({
        role: m.role, content: m.content,
        ...(m.images?.length && c.vision ? { images: m.images } : {}),
        ...(m.thinking ? { thinking: m.thinking } : {}),
        ...(m.calls?.length ? { tool_calls: m.calls.map(k => ({ function: { name: k.name, arguments: k.args } })) } : {}),
        ...(m.role === 'tool' ? { tool_name: m.name } : {}) })),
      options: { num_ctx: ctxSize(), ...(maxTokens ? { num_predict: maxTokens } : {}), ...(temperature != null ? { temperature } : {}) },
      ...(tools?.length && c.tools ? { tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) } : {}),
      ...(c.thinking ? { think: !!think } : {}), ...(format ? { format } : {}) };
    let done = false;
    for await (const l of lines((await call('/api/chat', body, signal)).body)) {
      const j = JSON.parse(l);
      if (j.error) throw new LlmError('model', String(j.error));
      const m = j.message || {};
      if (m.thinking) { out.thinking += m.thinking; onThink?.(m.thinking); }
      if (m.content) { out.text += m.content; onText?.(m.content); }
      for (const k of m.tool_calls || []) out.calls.push({ id: 'c' + out.calls.length, name: k.function?.name, args: k.function?.arguments || {} });
      if (j.done) { if (j.eval_count > 15 && j.eval_duration) speed = j.eval_count / (j.eval_duration / 1e9); done = true; out.cut = j.done_reason === 'length'; }
    }
    if (!done) throw new LlmError('model', 'انقطع النموذج قبل إكمال الرد.');
    return out;
  }
  const c = await caps(model);
  const body = {
    model, stream: true, ...(maxTokens ? { max_tokens: maxTokens } : {}), ...(temperature != null ? { temperature } : {}),
    messages: messages.map(m => ({
      role: m.role,
      content: m.images?.length && c.vision ? [{ type: 'text', text: m.content }, ...m.images.map(b => ({ type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + b } }))] : m.content,
      ...(m.calls?.length ? { tool_calls: m.calls.map(k => ({ id: k.id, type: 'function', function: { name: k.name, arguments: JSON.stringify(k.args) } })) } : {}),
      ...(m.role === 'tool' ? { tool_call_id: m.id } : {}) })),
    ...(tools?.length && c.tools ? { tools: tools.map(t => ({ type: 'function', function: { name: t.name, description: t.description, parameters: t.parameters } })) } : {}),
    ...(!isLocal() && /gpt-oss/.test(model) ? { reasoning_effort: think ? 'medium' : 'low' } : {}),
    ...(format ? { response_format: { type: 'json_object' } } : {}) };
  const acc = [];
  for await (const l of lines((await call('/v1/chat/completions', body, signal)).body)) {
    if (!l.startsWith('data:')) continue;
    const s = l.slice(5).trim(); if (s === '[DONE]') break;
    const j = JSON.parse(s); if (j.error) throw new LlmError(/tool/i.test(j.error.code || j.error.message) ? 'tools' : 'model', j.error.message || 'خطأ من النموذج');
    const ch = j.choices?.[0]; if (!ch) continue;
    const d = ch.delta || {};
    if (d.reasoning_content || d.reasoning) onThink?.(d.reasoning_content || d.reasoning);
    if (d.content) { out.text += d.content; onText?.(d.content); }
    for (const k of d.tool_calls || []) { const a = acc[k.index ?? 0] ||= { id: '', name: '', args: '' }; if (k.id) a.id = k.id; if (k.function?.name) a.name += k.function.name; if (k.function?.arguments) a.args += k.function.arguments; }
    if (ch.finish_reason === 'length') out.cut = true;
  }
  out.calls = acc.filter(Boolean).map((k, i) => { let args = {}; try { args = JSON.parse(k.args || '{}'); } catch { args = { _bad: true }; } return { id: k.id || 'c' + i, name: k.name, args }; });
  return out;
}

export async function json(o) {
  const r = await chat({ temperature: 0.2, maxTokens: 1500, ...o, think: false });
  const t = r.text; try { return JSON.parse(t.slice(t.indexOf('{'), t.lastIndexOf('}') + 1)); } catch { return null; }
}

export async function embed(texts, signal) {
  const model = EMBED(); if (!model) return null;
  try {
    const r = await (await call(LOCAL.kind === 'ollama' ? '/api/embed' : '/v1/embeddings', { model, input: texts }, signal, LOCAL)).json();
    const v = r.embeddings || r.data?.map(d => d.embedding);
    return v?.length === texts.length ? { model, vecs: v.map(x => Float32Array.from(x)) } : null;
  } catch (e) { if (signal?.aborted) throw e; return null; } // بلا نموذج فهرسة نعتمد مطابقة الكلمات
}

/* تنزيل النماذج في الخلفية */
export const pulls = new Map();
export async function pull(model) {
  if (pulls.get(model)?.busy) return;
  const p = { busy: true, status: 'يبدأ', pct: 0, err: '' }; pulls.set(model, p);
  try {
    for await (const l of lines((await call('/api/pull', { model, stream: true }, undefined, LOCAL)).body)) {
      const j = JSON.parse(l); if (j.error) throw Error(j.error);
      p.status = j.status || ''; if (j.total) p.pct = Math.round(100 * (j.completed || 0) / j.total);
    }
    p.pct = 100; p.status = 'اكتمل'; capCache.delete(model);
  } catch (e) { p.err = e.message; } finally { p.busy = false; }
}
