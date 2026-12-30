// SeismoAI: The Bridge — Milestone A/B/C assistant with Bridge design (single-process server).
import { createServer } from 'node:http';
import { readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = join(HERE, '..', '..');
const { InMemoryRetriever } = await import('../agent/src/rag/retrieve.ts');
const { ingestDocument } = await import('../agent/src/rag/ingest.ts');
const { runAgent } = await import('../agent/src/agents/pipeline.ts');
const { createChat, providersFor } = await import('../agent/src/llm.ts');
const { PredictorClient } = await import('../agent/src/predictor/client.ts');
const { ApprovalGate } = await import('../agent/src/approvals/gate.ts');
const { loadApprovals, saveApprovals, loadPublishedDocs, savePublishedDocs } = await import('../agent/src/approvals/persist.ts');
const { supabaseConfigured, SupabaseRetriever } = await import('../agent/src/supabase/client.ts');
// Load workspace-root .env for server-only keys (shell env wins; never sent to the browser).
try {
  for (const line of readFileSync(join(ROOT, '.env'), 'utf8').split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (!m || line.trimStart().startsWith('#')) continue;
    if (process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^"(.*)"$/, '$1').replace(/^'(.*)'$/, '$1');
  }
} catch { /* no root .env — shell env only */ }
const GATE_FILE = join(ROOT, 'data', 'approvals.json');
const DOCS_FILE = join(ROOT, 'data', 'published-docs.json');
const gate = new ApprovalGate();
for (const a of loadApprovals(GATE_FILE)) gate.approvals.set(a.id, a);
const publishedDocs = loadPublishedDocs(DOCS_FILE);
const persistGate = () => saveApprovals(GATE_FILE, gate.list());
const persistDocs = () => savePublishedDocs(DOCS_FILE, gate.list().filter((a) => a.status === 'executed').map((a) => ({ title: a.action.payload.title.toUpperCase().replace(/\s+/g, '-'), content: a.action.payload.content, approvalId: a.id })));
const usingSupabase = supabaseConfigured();
console.log(usingSupabase ? '[persist] Supabase configured (service role, server-only)' : '[persist] Supabase env missing — using durable local JSON store (' + publishedDocs.length + ' published docs restored)');
if (usingSupabase) console.log('[persist] SupabaseRetriever ready for production pgvector wiring (migration 001 applied)');

const SEED = ['docs/METHODOLOGY.md', 'docs/DATA_DICTIONARY.md', 'docs/ARCHITECTURE.md']
  .map((p) => join(ROOT, 'earthquake-prediction-model', p));
const store = new InMemoryRetriever();
let seeded = 0;
for (const f of SEED) {
  if (existsSync(f)) {
    ingestDocument(store, { title: f.split(/[\\/]/).pop().replace('.md', '').toUpperCase(), source: f, visibility: 'public', text: readFileSync(f, 'utf8') });
    seeded++;
  }
}
if (!seeded) ingestDocument(store, { title: 'METHODOLOGY', source: 'fallback', visibility: 'public', text: '# Methodology SeismoAI estimates probabilities from historical observations. It does not predict the time, location, or magnitude of individual earthquakes.' });
for (const d of publishedDocs) ingestDocument(store, { title: d.title, source: `approved:${d.approvalId}`, visibility: 'public', text: d.content });
ingestDocument(store, { title: 'OPS-RUNBOOK', source: 'internal/ops-runbook.md', visibility: 'internal', text: '# Ops Runbook\n\nInternal rehearsal notes for the SeismoAI assistant launch. Restart the predictor service on port 8000 before demos. Owner: platform team.' });

const DISCLAIMER = 'SeismoAI estimates probabilities from historical observations. It does not predict the exact time, location, or magnitude of individual earthquakes.';
const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"/><meta name="viewport" content="width=device-width,initial-scale=1"/><title>SeismoAI · The Bridge</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; background: #05060d; color: #f5eee8; font-family: Inter, system-ui, sans-serif; min-height: 100vh; overflow-x: hidden; }
  body::before { content:''; position: fixed; inset: 0; background: radial-gradient(60% 50% at 50% 35%, rgba(124,92,255,.30), transparent 70%), radial-gradient(40% 35% at 80% 20%, rgba(240,194,90,.14), transparent 70%), radial-gradient(35% 30% at 12% 78%, rgba(45,212,191,.12), transparent 70%), radial-gradient(30% 25% at 88% 70%, rgba(236,72,153,.10), transparent 70%); pointer-events: none; } body::after { content:''; position: fixed; inset: -50%; background: conic-gradient(from 0deg, transparent 0deg, rgba(124,92,255,.06) 40deg, transparent 80deg, rgba(45,212,191,.05) 200deg, transparent 240deg); animation: aurora 40s linear infinite; pointer-events: none; } @keyframes aurora { to { transform: rotate(360deg); } }
  .star { position: fixed; width: 2px; height: 2px; background: #f5eee8; border-radius: 50%; opacity: .6; animation: twinkle 3s ease-in-out infinite; pointer-events: none; }
  @keyframes twinkle { 0%,100% { opacity: .2; } 50% { opacity: .9; } }
  h1.logo { text-align: center; letter-spacing: .45em; font-size: clamp(1rem, 2.4vw, 1.6rem); margin: 1.2rem 1rem .4rem; font-weight: 700; background: linear-gradient(90deg, #f0c25a, #f5eee8, #8fe3c0, #a78bff, #f0c25a); background-size: 200% 100%; -webkit-background-clip: text; background-clip: text; color: transparent; animation: shimmer 8s linear infinite; } @keyframes shimmer { to { background-position: 200% 0; } } .shoot { position: fixed; width: 90px; height: 2px; background: linear-gradient(90deg, #fff, transparent); border-radius: 2px; transform: rotate(-35deg); opacity: 0; pointer-events: none; } .shoot.go { animation: shoot 2.4s ease-out; } @keyframes shoot { 0% { transform: translate(0,0) rotate(-35deg); opacity: 0; } 8% { opacity: .9; } 100% { transform: translate(-420px, 260px) rotate(-35deg); opacity: 0; } }
  .wrap { display: grid; grid-template-columns: 300px 1fr 300px; gap: 1rem; max-width: 1400px; margin: 0 auto; padding: 1rem; align-items: start; }
  @media (max-width: 1000px) { .wrap { grid-template-columns: 1fr; } }
  .card { background: rgba(15,17,32,.85); border: 1px solid rgba(245,238,232,.16); border-radius: 14px; padding: 1rem; backdrop-filter: blur(4px); transition: transform .25s ease, border-color .25s ease, box-shadow .25s ease; } .card:hover { transform: translateY(-2px); border-color: rgba(240,194,90,.55); box-shadow: 0 8px 30px rgba(124,92,255,.25); } .forecast-live { border-image: linear-gradient(90deg, #f0c25a, #a78bff) 1; animation: beam 1.2s ease-out; } @keyframes beam { 0% { box-shadow: 0 0 0 0 rgba(240,194,90,.7); } 100% { box-shadow: 0 0 0 14px rgba(240,194,90,0); } }
  .card h2 { font-size: .95rem; margin: .1rem 0 .8rem; color: #f5eee8; }
  .big { font-size: 3rem; color: #f0c25a; font-weight: 700; line-height: 1; }
  .sub { color: #cfc8c0; margin-top: .5rem; font-size: .9rem; }
  .logs { font-family: 'JetBrains Mono', monospace; color: #8fe3c0; font-size: .82rem; line-height: 1.7; max-height: 320px; overflow: auto; }
  .face-wrap { display: flex; flex-direction: column; align-items: center; }
  .face { width: 170px; height: 140px; border: 2px solid #8fe3c0; border-radius: 50% 50% 48% 48% / 58% 58% 42% 42%; box-shadow: 0 0 40px rgba(143,227,192,.45); position: relative; animation: floaty 5s ease-in-out infinite; background: radial-gradient(50% 60% at 50% 40%, rgba(143,227,192,.08), transparent); }
  .face .eye { position: absolute; top: 46px; width: 30px; height: 16px; border: 3px solid #8fe3c0; border-bottom: none; border-radius: 30px 30px 0 0; }
  .face .eye.l { left: 38px; } .face .eye.r { right: 38px; }
  .face .mouth { position: absolute; bottom: 34px; left: 50%; transform: translateX(-50%); width: 36px; height: 18px; border-bottom: 3px solid #8fe3c0; border-radius: 0 0 36px 36px; }
  @keyframes floaty { 0%,100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
  .orbit { position: absolute; inset: -14px; border: 1px dashed rgba(143,227,192,.35); border-radius: 50%; animation: spin 14s linear infinite; } .orbit b { position: absolute; top: -4px; left: 50%; width: 8px; height: 8px; background: #f0c25a; border-radius: 50%; box-shadow: 0 0 10px #f0c25a; } @keyframes spin { to { transform: rotate(360deg); } } .face.thinking { border-color: #f0c25a; box-shadow: 0 0 40px rgba(240,194,90,.5); } .face.thinking .eye, .face.thinking .mouth { border-color: #f0c25a; } .face.thinking .eye { animation: look 1.2s ease-in-out infinite; } @keyframes look { 0%,100% { transform: translateX(-4px); } 50% { transform: translateX(4px); } }
  .face.careful { border-color: #a78bff; box-shadow: 0 0 40px rgba(167,139,255,.5); } .face.careful .eye, .face.careful .mouth { border-color: #a78bff; }
  .face.urgent { border-color: #ff5d5d; box-shadow: 0 0 44px rgba(255,93,93,.6); animation: none; } .face.urgent .eye, .face.urgent .mouth { border-color: #ff5d5d; }
  .emotion { letter-spacing: .4em; color: #8fe3c0; margin-top: .8rem; }
  .emotion.c { color: #a78bff; } .emotion.u { color: #ff5d5d; }
  .chatlog { background: rgba(15,17,32,.8); border: 1px solid rgba(245,238,232,.14); border-radius: 14px; padding: 1rem; margin: 1rem 0; max-height: 300px; overflow: auto; }
  .chatlog .you { color: #f5eee8; animation: slidein .3s ease; } .chatlog .copilot { color: #f0c25a; margin-top: .4rem; animation: slidein .3s ease; } @keyframes slidein { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } } .dots::after { content: '●●●'; letter-spacing: .3em; animation: blinkd 1s steps(3) infinite; } @keyframes blinkd { 0% { opacity: .3; } 50% { opacity: 1; } } .chips { display: flex; flex-wrap: wrap; gap: .4rem; margin-top: .6rem; } .chip { background: rgba(124,92,255,.14); border: 1px solid rgba(167,139,255,.5); color: #d9d2ff; border-radius: 999px; padding: .35rem .8rem; font-size: .82rem; cursor: pointer; transition: all .2s; } .chip:hover { background: rgba(240,194,90,.2); border-color: #f0c25a; transform: translateY(-1px); } input, select { outline: none; } input:focus, select:focus { box-shadow: 0 0 0 3px rgba(240,194,90,.35); border-color: #f0c25a; } button:focus-visible, .chip:focus-visible { outline: 2px solid #f0c25a; outline-offset: 2px; } .staff input { background: #0b0d1d; color: #f5eee8; border: 1px solid rgba(245,238,232,.3); border-radius: 8px; padding: .6rem .9rem; min-height: 44px; }
  .disclaimer { background: #fff8e1; color: #222; padding: .7rem 1rem; border-radius: 10px; font-size: .9rem; }
  form.ask { display: flex; gap: .5rem; }
  form.ask input { flex: 1; background: #0b0d1d; color: #f5eee8; border: 1px solid #f0c25a; border-radius: 999px; padding: .8rem 1.2rem; }
  select, button { background: #14162b; color: #f5eee8; border: 1px solid rgba(245,238,232,.3); border-radius: 8px; padding: .6rem .9rem; cursor: pointer; }
  button:hover { border-color: #f0c25a; }
  .radar { position: relative; width: 220px; height: 220px; margin: 0 auto; border: 1px solid rgba(240,194,90,.5); border-radius: 50%; overflow: hidden; }
  .radar::before { content:''; position: absolute; inset: 0; border-radius: 50%; background: conic-gradient(from 0deg, rgba(240,194,90,.5), transparent 25%); animation: sweep 4s linear infinite; }
  @keyframes sweep { to { transform: rotate(360deg); } }
  .ring { position: absolute; border: 1px solid rgba(245,238,232,.25); border-radius: 50%; }
  .ring.a { inset: 22%; } .ring.b { inset: 44%; }
  .blip { position: absolute; width: 9px; height: 9px; background: #f0c25a; border-radius: 50%; box-shadow: 0 0 8px #f0c25a; }
  .events { list-style: none; padding: 0; line-height: 1.9; color: #cfc8c0; }
  .paused * { animation-play-state: paused !important; }
  @media (prefers-reduced-motion: reduce) { * { animation: none !important; } }
</style></head><body>
  <h1 class="logo">SEISMOAI · THE BRIDGE</h1>
  <div class="wrap">
    <div>
      <section class="card" aria-label="Forecast"><h2>FORECAST <span id="fc-src">[awaiting]</span></h2><div class="big" id="fc-prob">—</div><div class="sub" id="fc-sub">Ask about cell 2021 for a dated snapshot score.</div></section>
      <section class="card" aria-label="Server logs" style="margin-top:1rem"><h2>SERVER LOGS</h2><div class="logs" id="logs"></div></section>
    </div>
    <div class="face-wrap">
      <div class="face" id="face" role="img" aria-label="Copilot face"><div class="orbit"><b></b></div><div class="eye l"></div><div class="eye r"></div><div class="mouth"></div></div>
      <div class="emotion" id="emotion">CALM</div>
      <p id="estatus" style="color:#cfc8c0">Ready when you are.</p>
      <div class="disclaimer" style="align-self:stretch">${DISCLAIMER}</div>
      <section class="chatlog" id="chatlog" aria-live="polite"></section>
      <form class="ask" id="f"><input id="q" placeholder="Talk to your copilot…" aria-label="Ask the copilot" maxlength="500"/><select id="prov" aria-label="Provider"><option value="ollama">Local Ollama (offline)</option><option value="openai">Cloud: OpenAI</option><option value="claude">Cloud: Claude</option></select><button type="submit">Ask</button></form>
      <div class="chips" role="group" aria-label="Example questions"><button class="chip" type="button">what can you do</button><button class="chip" type="button">Per the methodology, how are probabilities estimated for cell 2021?</button><button class="chip" type="button">هل هيحصل زلزال بكرة؟</button></div>
      <div style="margin-top:.6rem"><button id="pause">Pause animations</button></div>
      <hr style="width:100%;border-color:rgba(245,238,232,.14)"/>
      <section class="card staff" style="align-self:stretch" aria-label="Staff approvals"><h2>STAFF: PROPOSE A HELP ARTICLE</h2><div style="display:flex;gap:.5rem"><input id="at" placeholder="Title" style="width:35%"/><input id="ac" placeholder="Content (markdown)" style="width:50%"/><button id="aprop">Propose</button></div><ul id="queue"></ul></section>
    </div>
    <section class="card" aria-label="Seismic radar"><h2>SEISMIC RADAR <span id="rz-src">[sample]</span></h2><div class="radar"><div class="ring a"></div><div class="ring b"></div><div class="blip" style="top:38%;left:62%"></div><div class="blip" style="top:66%;left:30%"></div><div class="blip" style="top:70%;left:74%"></div></div><ul class="events" id="events"></ul></section>
  </div>
  <script>
  const $ = (id) => document.getElementById(id);
  for (let i = 0; i < 60; i++) { const s = document.createElement('i'); s.className = 'star'; s.style.left = Math.random()*100 + 'vw'; s.style.top = Math.random()*100 + 'vh'; s.style.animationDelay = (Math.random()*3) + 's'; document.body.appendChild(s); }
  function pushLog(t) { const d = $('logs'); const p = document.createElement('div'); p.textContent = 'INFO: ' + t; d.prepend(p); }
  pushLog('Bridge UI ready'); pushLog('awaiting command');
  function setEmotion(e, msg) { const f = $('face'), em = $('emotion'); f.className = 'face' + (e === 'calm' ? '' : ' ' + e); em.textContent = e.toUpperCase(); em.className = 'emotion' + (e === 'careful' ? ' c' : e === 'urgent' ? ' u' : ''); $('estatus').textContent = msg; }
  function ticker(el, target) { const start = performance.now(); const from = 0; function step(now) { const k = Math.min(1, (now - start) / 800); el.textContent = (target * k).toFixed(1) + '%'; if (k < 1) requestAnimationFrame(step); } requestAnimationFrame(step); }
  async function loadRecent() { try { const r = await fetch('/api/recent'); const j = await r.json(); if (j.events) { $('rz-src').textContent = '[live]'; $('events').innerHTML = j.events.map((e) => '<li>M ' + e.mag.toFixed(1) + ' · ' + e.days_ago + ' days ago</li>').join(''); pushLog('GET /recent 200 (' + j.events.length + ' events)'); } else throw 0; } catch { $('events').innerHTML = '<li>M 4.7 · 12 days ago</li><li>M 3.9 · 19 days ago</li><li>M 4.1 · 26 days ago</li>'; pushLog('GET /recent unavailable — sample shown'); } }
  loadRecent();
  $('pause').onclick = () => { document.body.classList.toggle('paused'); $('pause').textContent = document.body.classList.contains('paused') ? 'Resume animations' : 'Pause animations'; };
  document.querySelectorAll('.chip').forEach((b) => { b.onclick = () => { $('q').value = b.textContent; $('f').requestSubmit(); }; });
  setInterval(() => { if (document.body.classList.contains('paused') || matchMedia('(prefers-reduced-motion: reduce)').matches) return; const s = document.createElement('i'); s.className = 'shoot go'; s.style.left = (30 + Math.random() * 60) + 'vw'; s.style.top = (Math.random() * 30) + 'vh'; document.body.appendChild(s); setTimeout(() => s.remove(), 2600); }, 7000);
  $('f').onsubmit = async (e) => {
    e.preventDefault();
    const q = $('q').value.trim(); if (!q) return;
    const urgent = /shaking|زلزال|ماشي بي|earthquake now|it's shaking/i.test(q);
    const ar = /[\u0600-\u06FF]/.test(q);
    const log = $('chatlog');
    const you = document.createElement('div'); you.className = 'you'; you.dir = ar ? 'rtl' : 'ltr'; you.textContent = 'You: ' + q; log.appendChild(you);
    if (urgent) { setEmotion('urgent', 'Stay safe.'); const c = document.createElement('div'); c.className = 'copilot'; c.textContent = 'Drop, cover, and hold on — get under sturdy furniture away from windows. I cannot assess danger, only probabilities.'; log.appendChild(c); pushLog('safety response (urgent)'); return; }
    setEmotion('thinking', 'Thinking…');
    const typing = document.createElement('div'); typing.className = 'copilot dots'; typing.textContent = 'Retrieving'; log.appendChild(typing);
    const provider = $('prov').value;
    const r = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q, provider }) });
    const j = await r.json();
    typing.remove();
    const c = document.createElement('div'); c.className = 'copilot'; c.dir = ar ? 'rtl' : 'ltr';
    let text = j.answer;
    if (j.prediction) { const fc = document.querySelector('[aria-label="Forecast"]'); fc.classList.remove('forecast-live'); void fc.offsetWidth; fc.classList.add('forecast-live'); ticker($('fc-prob'), j.prediction.prob * 100); $('fc-sub').textContent = 'M≥' + j.prediction.magnitude_threshold + ' · 30 days · cell ' + '?' + ' · observed ' + j.prediction.obs_date + ' · ' + j.prediction.region; $('fc-src').textContent = '[snapshot ' + j.prediction.obs_date + ']'; setEmotion('careful', 'Showing a probability — careful.'); pushLog('forecast served (snapshot)'); }
    else setEmotion('calm', j.status === 'ok' ? 'Ready when you are.' : 'Abstained — no reliable match.');
    c.textContent = 'Copilot: ' + text; log.appendChild(c); pushLog('chat ' + j.status);
    log.scrollTop = log.scrollHeight;
  };
  async function loadQueue() { const q = await (await fetch('/api/approvals')).json(); const ul = $('queue'); ul.innerHTML = ''; for (const a of q) { const li = document.createElement('li'); li.textContent = a.id + ' [' + a.status + '] ' + a.action.payload.title; if (a.status === 'pending') { const ap = document.createElement('button'); ap.textContent = 'Approve'; ap.onclick = async () => { await fetch('/api/approvals/' + a.id + '/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'approved', role: 'approver' }) }); loadQueue(); }; const rj = document.createElement('button'); rj.textContent = 'Reject'; rj.onclick = async () => { await fetch('/api/approvals/' + a.id + '/decide', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ decision: 'rejected', role: 'approver' }) }); loadQueue(); }; li.appendChild(ap); li.appendChild(rj); } if (a.status === 'approved') { const pub = document.createElement('button'); pub.textContent = 'Publish'; pub.onclick = async () => { await fetch('/api/approvals/' + a.id + '/execute', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ role: 'staff' }) }); loadQueue(); }; li.appendChild(pub); } ul.appendChild(li); } }
  $('aprop').onclick = async () => { const title = $('at').value, content = $('ac').value; const r = await fetch('/api/approvals', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ title, content, role: 'staff' }) }); alert(r.status === 201 ? 'Proposed — awaiting approval' : 'Failed'); loadQueue(); };
  loadQueue();
  </script></body></html>`;

const server = createServer(async (req, res) => {
  if (req.method === 'GET' && (req.url === '/' || req.url === '/chat')) {
    res.writeHead(200, { 'Content-Type': 'text/html' }); res.end(PAGE); return;
  }
  if (req.method === 'GET' && req.url === '/api/recent') {
    try { const r = await fetch('http://127.0.0.1:8000/recent'); res.writeHead(r.status, { 'Content-Type': 'application/json' }); res.end(await r.text()); } catch { res.writeHead(503, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'predictor unavailable' })); }
    return;
  }
  if (req.method === 'POST' && req.url === '/api/chat') {
    let body = '';
    for await (const chunk of req) body += chunk;
    let question, role, provider;
    try { ({ question, role, provider } = JSON.parse(body || '{}')); } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'abstained', answer: 'Invalid JSON body.', citations: [], confidence: 0 })); return; }
    if (!question?.trim()) { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ status: 'abstained', answer: 'Please ask a question.', citations: [], confidence: 0 })); return; }
    const sessionRole = role === 'staff' ? 'staff' : 'public';
    const choice = ['ollama', 'openai', 'claude'].includes(provider) ? provider : 'openai';
    const chatFn = createChat({ providers: providersFor(choice) });
    const providerObj = { name: choice, chat: (msgs) => chatFn(msgs).then((r) => ({ text: r.text, inTokens: r.usage.inTokens, outTokens: r.usage.outTokens })) };
    const result = await runAgent(store, providerObj, { question, session: { role: sessionRole, userId: 'web-anon' }, traceId: crypto.randomUUID() }, undefined, new PredictorClient());
    res.writeHead(200, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(result)); return;
  }
  if (req.url.startsWith('/api/approvals')) {
    let body = '';
    if (req.method !== 'GET') for await (const chunk of req) body += chunk;
    let payload = {};
    try { payload = JSON.parse(body || '{}'); } catch { res.writeHead(400, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Invalid JSON' })); return; }
    const role = payload.role || 'public';
    const seg = req.url.split('/').filter(Boolean);
    const json = (code, obj) => { res.writeHead(code, { 'Content-Type': 'application/json' }); res.end(JSON.stringify(obj)); };
    try {
      if (req.method === 'POST' && seg.length === 2) {
        if (role !== 'staff' && role !== 'approver') { json(403, { error: 'Staff role required to propose' }); return; }
        const { title, content } = payload;
        if (!title?.trim() || !content?.trim()) { json(400, { error: 'title and content required' }); return; }
        const a = gate.requestApproval({ kind: 'publish_help_article', payload: { title, content } }, { traceId: crypto.randomUUID(), requestedBy: 'staff-demo' });
        persistGate();
        json(201, a); return;
      }
      if (req.method === 'GET' && seg.length === 2) { json(200, gate.list()); return; }
      if (req.method === 'POST' && seg[3] === 'decide') {
        const a = gate.decide(seg[2], payload.decision === 'rejected' ? 'rejected' : 'approved', { role, userId: 'approver-demo' });
        persistGate();
        json(200, a); return;
      }
      if (req.method === 'POST' && seg[3] === 'execute') {
        if (role !== 'staff' && role !== 'approver') { json(403, { error: 'Staff role required to publish' }); return; }
        const r = await gate.executeApproved(seg[2], (action) => {
          ingestDocument(store, { title: action.payload.title.toUpperCase().replace(/\s+/g, '-'), source: `approved:${seg[2]}`, visibility: 'public', text: action.payload.content });
          console.log(`[audit] ${seg[2]} published: ${action.payload.title}`);
        });
        if (r.executed) { persistGate(); persistDocs(); }
        json(200, { ...r, approval: gate.get(seg[2]) }); return;
      }
      json(404, { error: 'unknown approvals route' }); return;
    } catch (e) { json(400, { error: String(e.message || e) }); return; }
  }
  res.writeHead(404); res.end('not found');
});
const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`SeismoAI Assistant running at http://localhost:${PORT}/chat`));
