import { expect } from '../../test/harness.ts';
import type { TestCase } from '../../test/harness.ts';
import { Tracer } from './trace.ts';

export const cases: TestCase[] = [
  { name: 'summary aggregates spans under one traceId', run: async () => {
      const t = new Tracer();
      await t.log('trace-1', { agent: 'retriever', latencyMs: 100, inTokens: 10, outTokens: 5, costUsd: 0.001, status: 'success', toolsCalled: [] });
      await t.log('trace-1', { agent: 'synthesizer', latencyMs: 250, inTokens: 50, outTokens: 200, costUsd: 0.01, status: 'success', toolsCalled: [] });
      const s = t.getRunSummary('trace-1');
      expect(s.totalLatencyMs === 350, `latency ${s.totalLatencyMs}`);
      expect(Math.abs(s.totalCostUsd - 0.011) < 1e-9, `cost ${s.totalCostUsd}`);
      expect(s.agentsRun.join(',') === 'retriever,synthesizer', `agents ${s.agentsRun}`);
    } },
  { name: 'circuit breaker opens after 3 failures', run: async () => {
      const t = new Tracer();
      for (let i = 0; i < 3; i++) await t.log('trace-2', { agent: 'llm', latencyMs: 10, inTokens: 0, outTokens: 0, costUsd: 0, status: 'failure', toolsCalled: [] });
      expect(t.breakerOpen() === true, 'breaker should be open');
    } },
];
