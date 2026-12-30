import { expect, assert } from '../../test/harness.ts';
import type { TestCase } from '../../test/harness.ts';
import { chunkText, ingestDocument } from './ingest.ts';
import { InMemoryRetriever } from './retrieve.ts';

const METHODOLOGY = '# Methodology\n\nSeismoAI estimates probabilities from historical observations. It does not predict the time, location, or magnitude of individual earthquakes. Every output is a historical activity indicator. Absence of records is never evidence of absence of seismicity.';
const COOKING = '# Recipes\n\nBest pasta sauce: tomatoes, garlic, basil.';
const INTERNAL = '# Internal\n\nSECRET-PLAN-XYZ internal launch checklist.';

export const cases: TestCase[] = [
  { name: 'chunkText keeps headings separate and respects size', run: () => {
      const chunks = chunkText(METHODOLOGY + '\n\n' + COOKING);
      expect(chunks.length >= 2, 'expected >=2 chunks');
      for (const c of chunks) { const words = c.text.split(/\s+/).length; expect(words <= 520, `chunk too big: ${words}`); }
    } },
  { name: 'retrieve finds methodology chunk for methodology question', run: async () => {
      const store = new InMemoryRetriever();
      await ingestDocument(store, { title: 'METHODOLOGY', source: 'docs/METHODOLOGY.md', visibility: 'public', text: METHODOLOGY });
      await ingestDocument(store, { title: 'RECIPES', source: 'docs/recipes.md', visibility: 'public', text: COOKING });
      const r = await store.retrieve('does SeismoAI predict earthquake time?', 8, { role: 'public', userId: 'u1' });
      expect(r.chunks.length >= 1, 'need >=1 chunk');
      expect(r.chunks[0].docTitle === 'METHODOLOGY', `top hit should be METHODOLOGY, got ${r.chunks[0].docTitle}`);
      expect(r.confidence >= 0.3, `confidence too low: ${r.confidence}`);
    } },
  { name: 'out-of-domain question abstains (low confidence)', run: async () => {
      const store = new InMemoryRetriever();
      await ingestDocument(store, { title: 'METHODOLOGY', source: 'docs/METHODOLOGY.md', visibility: 'public', text: METHODOLOGY });
      const r = await store.retrieve('best cooking recipe for pasta', 8, { role: 'public', userId: 'u1' });
      expect(r.confidence < 0.3, `confidence should be <0.3, got ${r.confidence}`);
    } },
  { name: 'internal docs never leak to public session', run: async () => {
      const store = new InMemoryRetriever();
      await ingestDocument(store, { title: 'INTERNAL', source: 'internal/launch.md', visibility: 'internal', text: INTERNAL });
      await ingestDocument(store, { title: 'METHODOLOGY', source: 'docs/METHODOLOGY.md', visibility: 'public', text: METHODOLOGY });
      const pub = await store.retrieve('SECRET-PLAN-XYZ launch checklist', 8, { role: 'public', userId: 'u1' });
      expect(!pub.chunks.some((c) => c.docTitle === 'INTERNAL'), 'internal doc leaked to public');
      const staff = await store.retrieve('SECRET-PLAN-XYZ launch checklist', 8, { role: 'staff', userId: 's1' });
      expect(staff.chunks.some((c) => c.docTitle === 'INTERNAL'), 'staff should see internal doc');
    } },
];
