import type { TestCase } from '../test/harness.ts';
import { expect } from '../test/harness.ts';
import { renderAnswerHtml, DISCLAIMER } from './render.ts';

export const cases: TestCase[] = [
  { name: 'ok answer shows disclaimer, answer, citations', run: () => {
      const html = renderAnswerHtml({ status: 'ok', answer: 'It estimates probabilities. [METHODOLOGY]', citations: [{ docTitle: 'METHODOLOGY', source: 'docs/METHODOLOGY.md' }], confidence: 0.8 });
      expect(html.includes('does not predict'), 'disclaimer missing');
      expect(html.includes('METHODOLOGY'), 'citation missing');
    } },
  { name: 'abstention shows safe message without citations', run: () => {
      const html = renderAnswerHtml({ status: 'abstained', answer: "I don't have reliable information on that.", citations: [], confidence: 0.1 });
      expect(html.includes("don't have reliable"), 'abstention message missing');
      expect(!html.includes('<ul'), 'no citation list on abstention');
    } },
  { name: 'answer HTML is escaped', run: () => {
      const html = renderAnswerHtml({ status: 'ok', answer: '<script>alert(1)</script>', citations: [], confidence: 0.5 });
      expect(!html.includes('<script>'), 'script tag not escaped');
      expect(html.includes('&lt;script&gt;'), 'escaped form expected');
    } },
];
