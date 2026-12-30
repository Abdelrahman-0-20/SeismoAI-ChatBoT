import { expect, assert } from '../test/harness.ts';
import type { TestCase } from '../test/harness.ts';
import { createChat, LlmUnavailable, FakeProvider, ProviderError, ollamaProvider } from './llm.ts';

export const cases: TestCase[] = [
  { name: 'fallback returns secondary model text on primary failure', run: async () => {
      const chat = createChat({ providers: [new FakeProvider('primary', true), new FakeProvider('fallback', false, 'hello from fallback')] });
      const r = await chat([{ role: 'user', content: 'hi' }]);
      expect(r.text === 'hello from fallback', `got: ${r.text}`);
      expect(r.model === 'fallback', `model: ${r.model}`);
    } },
  { name: 'all providers failing throws LlmUnavailable without leaking keys', run: async () => {
      const chat = createChat({ providers: [new FakeProvider('primary', true)] });
      let threw: unknown = null;
      try { await chat([{ role: 'user', content: 'hi' }]); } catch (e) { threw = e; }
      expect(threw instanceof LlmUnavailable, 'expected LlmUnavailable');
      expect(!String((threw as Error).message).includes('sk-'), 'key leaked');
    } },
  { name: 'ollama provider fails cleanly when server is down', run: async () => {
      const p = ollamaProvider('http://127.0.0.1:9', 'llama3.2');
      let threw: unknown = null; try { await p.chat([{ role: 'user', content: 'hi' }]); } catch (e) { threw = e; }
      expect(threw !== null, 'expected ollama failure to throw');
    } },
  { name: 'usage cost is computed from token counts', run: async () => {
      const chat = createChat({ providers: [new FakeProvider('primary', false, 'ok')] });
      const r = await chat([{ role: 'user', content: 'hi' }]);
      expect(r.usage.costUsd > 0, `cost should be >0, got ${r.usage.costUsd}`);
      expect(r.usage.inTokens > 0 && r.usage.outTokens > 0, 'tokens should be positive');
    } },
];
