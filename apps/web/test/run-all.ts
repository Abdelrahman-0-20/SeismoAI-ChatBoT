import type { TestCase } from './harness.ts';
import { cases as render } from '../lib/render.test.ts';
const suites: Record<string, TestCase[]> = { render };
let pass = 0, fail = 0;
for (const [suite, list] of Object.entries(suites)) {
  for (const tc of list) {
    try { await tc.run(); pass++; console.log(`ok ${suite} - ${tc.name}`); }
    catch (e) { fail++; console.log(`FAIL ${suite} - ${tc.name}: ${(e as Error).message}`); }
  }
}
console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail > 0 ? 1 : 0);
