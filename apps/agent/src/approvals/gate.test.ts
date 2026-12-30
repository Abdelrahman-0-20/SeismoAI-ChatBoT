import type { TestCase } from '../../test/harness.ts';
import { expect } from '../../test/harness.ts';
import { ApprovalGate, hashPayload } from './gate.ts';

const ACTION = { kind: 'publish_help_article' as const, payload: { title: 'How scores work', content: '# How scores work\n\nScores are probabilities from historical observations.' } };
const APPROVER = { role: 'approver', userId: 'boss1' };

export const cases: TestCase[] = [
  { name: 'pending approval cannot execute', run: async () => {
      const g = new ApprovalGate();
      const a = g.requestApproval(ACTION, { traceId: 't', requestedBy: 'staff1' });
      const r = await g.executeApproved(a.id, () => { throw new Error('must not run'); });
      expect(r.executed === false, 'pending must not execute');
      expect(a.status === 'pending', 'still pending');
    } },
  { name: 'approve then execute runs exactly once (concurrent safe)', run: async () => {
      const g = new ApprovalGate();
      const a = g.requestApproval(ACTION, { traceId: 't', requestedBy: 'staff1' });
      g.decide(a.id, 'approved', APPROVER);
      let runs = 0;
      const [first, second] = await Promise.all([g.executeApproved(a.id, async () => { runs++; }), g.executeApproved(a.id, async () => { runs++; })]);
      expect(runs === 1, `expected 1 execution, got ${runs}`);
      expect(first.executed === true && second.executed === false, 'second call must be no-op');
      expect(a.status === 'executed', 'status executed');
    } },
  { name: 'non-approver role cannot decide', run: async () => {
      const g = new ApprovalGate();
      const a = g.requestApproval(ACTION, { traceId: 't', requestedBy: 'staff1' });
      let threw: unknown = null; try { g.decide(a.id, 'approved', { role: 'staff', userId: 's' }); } catch (e) { threw = e; }
      expect(threw !== null && String((threw as Error).message).includes('Unauthorized'), 'unauthorized decision must fail');
      expect(a.status === 'pending', 'still pending');
    } },
  { name: 'rejected approval never executes', run: async () => {
      const g = new ApprovalGate();
      const a = g.requestApproval(ACTION, { traceId: 't', requestedBy: 'staff1' });
      g.decide(a.id, 'rejected', APPROVER);
      const r = await g.executeApproved(a.id, () => { throw new Error('must not run'); });
      expect(r.executed === false && a.status === 'rejected', 'rejected must not execute');
    } },
  { name: 'tampered payload is refused at execution', run: async () => {
      const g = new ApprovalGate();
      const a = g.requestApproval(ACTION, { traceId: 't', requestedBy: 'staff1' });
      g.decide(a.id, 'approved', APPROVER);
      (a.action.payload as { content: string }).content = 'TAMPERED';
      let threw: unknown = null; try { await g.executeApproved(a.id, () => {}); } catch (e) { threw = e; }
      expect(threw !== null && String((threw as Error).message).includes('hash'), 'tamper must be refused');
    } },
  { name: 'payload hash is stable for identical actions', run: () => {
      expect(hashPayload(ACTION) === hashPayload(JSON.parse(JSON.stringify(ACTION))), 'hash must be deterministic');
    } },
];
