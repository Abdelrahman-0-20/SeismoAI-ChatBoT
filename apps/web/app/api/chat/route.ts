import { InMemoryRetriever } from '../../../../agent/src/rag/retrieve.ts';
import { ingestDocument } from '../../../../agent/src/rag/ingest.ts';
import { runAgent } from '../../../../agent/src/agents/pipeline.ts';
import { createEnvChat } from '../../../../agent/src/llm.ts';
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
// Milestone A seeds from the cloned repo docs (exact paths; falls back to a minimal snippet).
const SEED_FILES = ['docs/METHODOLOGY.md', 'docs/DATA_DICTIONARY.md', 'docs/ARCHITECTURE.md'].map((p) => join(ROOT, '..', '..', 'earthquake-prediction-model', p));

function seed(): InMemoryRetriever {
  const store = new InMemoryRetriever();
  let seeded = false;
  for (const f of SEED_FILES) {
    if (existsSync(f)) {
      const text = readFileSync(f, 'utf8');
      const title = f.split('/').pop()?.replace('.md', '').toUpperCase() ?? 'DOC';
      ingestDocument(store, { title, source: f, visibility: 'public', text });
      seeded = true;
    }
  }
  if (!seeded) {
    ingestDocument(store, { title: 'METHODOLOGY', source: 'fallback', visibility: 'public', text: '# Methodology SeismoAI estimates probabilities from historical observations. It does not predict the time, location, or magnitude of individual earthquakes.' });
  }
  return store;
}

const store = seed();

export async function POST(req: Request) {
  const { question } = (await req.json()) as { question: string };
  if (!question?.trim()) return Response.json({ status: 'abstained', answer: 'Please ask a question.', citations: [], confidence: 0 }, { status: 400 });
  // Milestone A: public session only. Internal/staff access arrives in Milestone B.
  const result = await runAgent(store, createEnvChat() as never, { question, session: { role: 'public', userId: 'web-anon' }, traceId: crypto.randomUUID() });
  return Response.json(result);
}
