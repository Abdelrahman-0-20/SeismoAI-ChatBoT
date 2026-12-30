import type { TestCase } from './harness.ts';
import { cases as rag } from '../src/rag/rag.test.ts';
import { cases as llm } from '../src/llm.test.ts';
import { cases as trace } from '../src/observability/trace.test.ts';
import { cases as pipeline } from '../src/agents/pipeline.test.ts';
import { cases as gate } from '../src/approvals/gate.test.ts';
import { cases as persist } from '../src/approvals/persist.test.ts';

const suites: Record<string, TestCase[]> = { rag, llm, trace, pipeline, gate, persist };
async function main(): Promise<void> {
  let pass = 0, fail = 0;
  for (const [suite, list] of Object.entries(suites)) {
    for (const tc of list) {
      try { await tc.run(); pass++; console.log(`ok ${suite} - ${tc.name}`); }
      catch (e) { fail++; console.log(`FAIL ${suite} - ${tc.name}: ${(e as Error).message}`); }
    }
  }
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail > 0 ? 1 : 0);
}
await main();
