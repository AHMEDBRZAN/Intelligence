// عقل تجريبي يقلّد Ollama ومحرك البحث، للاختبار فقط
import http from 'node:http';
export const seen = [], online = [];
const read = async q => { const b = []; for await (const c of q) b.push(c); return JSON.parse(Buffer.concat(b).toString() || '{}'); };
let installed = [{ name: 'fake:1b', size: 1 }];
export const fake = http.createServer(async (q, s) => {
  const line = o => s.write(JSON.stringify(o) + '\n'), u = new URL(q.url, 'http://x');
  if (u.pathname === '/search') return s.end(JSON.stringify({ results: [{ url: 'https://example.org/' + encodeURIComponent(u.searchParams.get('q')), title: 'نتيجة ' + u.searchParams.get('q'), content: 'السعر 77 ديناراً' }, { url: 'javascript:alert(1)', title: 'x' }] }));
  if (u.pathname === '/api/tags') return s.end(JSON.stringify({ models: installed }));
  if (u.pathname === '/v1/models') return s.end(JSON.stringify({ data: [{ id: 'openai/gpt-oss-120b' }, { id: 'whisper-large' }] }));
  const b = await read(q);
  if (u.pathname === '/v1/chat/completions') {
    if (q.headers.authorization !== 'Bearer gsk_goodkey_1234567890') { s.statusCode = 401; return s.end('{}'); }
    online.push(b); const l = b.messages.at(-1).content; if (l.trim() === "حد") { s.statusCode = 429; s.setHeader('retry-after', '12'); return s.end('{}'); }
    if (/أداة معطوبة/.test(l) && b.tools) { s.statusCode = 400; return s.end('{"error":{"code":"tool_use_failed"}}'); }
    const sse = o => s.write('data: ' + JSON.stringify(o) + '\n\n'); const t = b.response_format ? '{"title":"سريع","stopped":"س","next":"ت","summary":"م","remember":[]}' : 'جواب سريع';
    for (const c of t.match(/.{1,5}/g)) sse({ choices: [{ delta: { content: c } }] }); sse({ choices: [{ delta: {}, finish_reason: 'stop' }] }); return s.end('data: [DONE]\n\n'); }
  if (u.pathname === '/api/show') return s.end(JSON.stringify({ capabilities: ['completion', 'tools', 'vision', 'thinking'] }));
  if (u.pathname === '/api/embed') return s.end(JSON.stringify({ embeddings: b.input.map(t => { const v = Array(8).fill(0.01); for (const c of t) v[c.charCodeAt(0) % 8]++; return v; }) }));
  if (u.pathname === '/api/pull') { line({ status: 'pulling', total: 10, completed: 5 }); installed = [...installed, { name: b.model, size: 5 }]; return s.end(JSON.stringify({ status: 'success' }) + '\n'); }
  seen.push(b); const last = b.messages.at(-1), all = JSON.stringify(b.messages);
  const say = async (t, r = 'stop', ms = 0) => { for (let i = 0; i < t.length; i += 12) { line({ message: { role: 'assistant', content: t.slice(i, i + 12) }, done: false }); if (ms) await new Promise(r => setTimeout(r, ms)); if (s.destroyed) return; } s.end(JSON.stringify({ message: { content: '' }, done: true, done_reason: r }) + '\n'); };
  if (b.format?.properties?.remember) return say(JSON.stringify({ title: 'عنوان تجريبي', stopped: 'أنهينا الجزء الأول', next: 'نبدأ الجزء الثاني', summary: 'ملخص', remember: /اسمي علي/.test(all) ? ['اسمه علي'] : [] }));
  if (b.format?.properties?.queries) return say('{"queries":["س1","س2","س3"]}');
  if (b.format?.properties?.query) return say('{"query":"سعر"}');
  if (last.role === 'tool') return say('الجواب بعد الأداة: ' + last.content.slice(0, 200));
  if (/الفحص الآلي/.test(last.content)) return say('صححته.\n\n```js file=app.js\ndocument.getElementById("x").textContent="يعمل"\n```');
  if (/بلا إغلاق/.test(last.content)) return say('```html file=index.html\n<button>زر</button>');
  if (/مسألة/.test(last.content)) return s.end(JSON.stringify({ message: { content: '', thinking: 'أفكر', tool_calls: [{ function: { name: 'run_python', arguments: { code: 'print(sum(range(101)))' } } }] }, done: true, done_reason: 'stop' }) + '\n');
  if (/داخلي/.test(last.content)) return s.end(JSON.stringify({ message: { content: '', tool_calls: [{ function: { name: 'read_url', arguments: { url: 'http://127.0.0.1/' } } }] }, done: true }) + '\n');
  if (/ابن/.test(last.content)) return say('تفضل.\n\n```html file=index.html\n<!DOCTYPE html><html><head></head><body><h1 id="x">-</h1><script src="app.js"></script></body></html>\n```\n\n```js file=app.js\ndocument.getElementById("x").textContent=("يعمل"\n```');
  if (/طويل/.test(last.content)) return say('كلمة '.repeat(300), 'stop', 25);
  if (/أكمل من آخر حرف/.test(last.content)) return say('والنهاية.');
  if (/مقطوع/.test(last.content)) return say('نص ناقص ', 'length');
  if (/ملاحظات_البحث/.test(last.content)) return say('الخلاصة [1] و[2].');
  return say('أهلاً، الناتج $x^2=4$ والمصدر [1].');
});
