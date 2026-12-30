import type { TestCase } from '../../test/harness.ts';
import { expect } from '../../test/harness.ts';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadApprovals, saveApprovals, loadPublishedDocs, savePublishedDocs } from './persist.ts';
import type { Approval } from './gate.ts';

const base = join(tmpdir(), 'seismo-persist-test');

export const cases: TestCase[] = [
  { name: 'approvals save/load roundtrip', run: () => {
      const path = join(base, 'approvals.json');
      const list = [{ id: 'appr-1', status: 'executed', action: { kind: 'publish_help_article', payload: { title: 'T', content: 'C' } }, payloadHash: 'h', traceId: 't', requestedBy: 's', createdAt: 1 }] as unknown as Approval[];
      saveApprovals(path, list);
      const back = loadApprovals(path);
      expect(back.length === 1 && back[0].id === 'appr-1' && back[0].status === 'executed', 'roundtrip failed');
    } },
  { name: 'missing/corrupt file loads as empty', run: () => {
      expect(loadApprovals(join(base, 'does-not-exist.json')).length === 0, 'missing should be empty');
      expect(loadPublishedDocs(join(base, 'nope.json')).length === 0, 'missing docs should be empty');
    } },
  { name: 'published docs roundtrip', run: () => {
      const path = join(base, 'published.json');
      savePublishedDocs(path, [{ title: 'HELLO', content: 'world', approvalId: 'appr-9' }]);
      const back = loadPublishedDocs(path);
      expect(back.length === 1 && back[0].title === 'HELLO', 'docs roundtrip failed');
    } },
];
