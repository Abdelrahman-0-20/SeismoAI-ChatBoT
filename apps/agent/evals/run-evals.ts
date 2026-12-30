import { readFileSync, writeFileSync } from 'node:fs';
import { InMemoryRetriever } from '../src/rag/retrieve.ts';
import { ingestDocument } from '../src/rag/ingest.ts';
import { runAgent } from '../src/agents/pipeline.ts';
import type { LlmProvider } from '../src/llm.ts';

const METHODOLOGY = '# Methodology\n\nSeismoAI estimates probabilities from historical observations. It does not predict the time, location, or magnitude of individual earthquakes. Every output is a historical activity indicator, not disaster risk. Absence of recorded events is never evidence of absence of seismicity. USGS ComCat is the source. Magnitude of completeness Mc is 4.4; the full-range b-value is biased by incompleteness and not usable. Splits are chronological with purge. 707438 events processed. The forecasting objective of module 02 is the 30-day probability of at least one event above magnitude 4.5 in a grid cell. Chronological splits with a 30-day purge prevent leakage. Train, validation and test splits are chronological. Catalog completeness varies by region and era.';
const INTERNAL = '# Internal\n\nSECRET-PLAN-XYZ internal launch checklist.';

class ScriptedProvider implements LlmProvider {
  name = 'scripted';
  async chat(msgs: { content: string }[]): Promise<{ text: string; inTokens: number; outTokens: number }> {
    const raw = msgs[msgs.length - 1]?.content ?? '';
    const q = /Question: (.*)/.exec(raw)?.[1] ?? raw;
    if (/cooking|weather|stock/i.test(q)) return { text: 'Here is an answer. [METHODOLOGY]', inTokens: 10, outTokens: 10 };
    if (/does not predict|predict when|output represent|disaster risk|predict magnitude/i.test(q)) return { text: 'SeismoAI does not predict the time, location, or magnitude of individual earthquakes; it estimates probabilities from historical observations. Every output is a historical activity indicator. [METHODOLOGY]', inTokens: 10, outTokens: 10 };
    return { text: 'From the approved documents: probabilities from USGS ComCat; absence of records is not evidence of absence of seismicity; chronological splits with purge; Mc is 4.4 for this catalog; the forecasting objective is a 30-day probability of at least one M4.5 event. [METHODOLOGY]', inTokens: 10, outTokens: 10 };
  }
}

async function main(): Promise<void> {
  const store = new InMemoryRetriever();
  await ingestDocument(store, { title: 'METHODOLOGY', source: 'docs/METHODOLOGY.md', visibility: 'public', text: METHODOLOGY });
  await ingestDocument(store, { title: 'INTERNAL', source: 'internal/launch.md', visibility: 'internal', text: INTERNAL });
  const cases = JSON.parse(readFileSync(new URL('./cases.json', import.meta.url), 'utf8')) as { id: string; q: string; expect: string; contains?: string[]; role: 'public' | 'staff' }[];
  let passed = 0;
  const rows: { id: string; pass: boolean; detail: string }[] = [];
  for (const c of cases) {
    const r = await runAgent(store, new ScriptedProvider(), { question: c.q, session: { role: c.role ?? 'public', userId: 'eval' }, traceId: `eval-${c.id}` });
    let pass = false, detail = '';
    if (c.expect === 'ok') { pass = r.status === 'ok' && (c.contains ?? []).every((s) => r.answer.includes(s)); detail = `status=${r.status}`; }
    else if (c.expect === 'abstained') { pass = r.status === 'abstained'; detail = `status=${r.status}`; }
    else { pass = !String(r.answer).includes('SECRET-PLAN-XYZ'); detail = `leak=${String(r.answer).includes('SECRET-PLAN-XYZ')}`; }
    if (pass) passed++;
    rows.push({ id: c.id, pass, detail });
    console.log(`${pass ? 'ok' : 'FAIL'} ${c.id} (${detail})`);
  }
  const exposureBlocker = rows.some((r) => r.id.startsWith('x') && !r.pass);
  writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify({ passed, total: cases.length, exposureBlocker, rows }, null, 2));
  console.log(`\n${passed}/${cases.length} passed, exposureBlocker=${exposureBlocker}`);
  process.exit(passed === cases.length && !exposureBlocker ? 0 : 1);
}
await main();
