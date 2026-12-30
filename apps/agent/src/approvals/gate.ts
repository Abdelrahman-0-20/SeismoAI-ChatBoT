import { createHash } from 'node:crypto';

export type ApprovalAction = { kind: 'publish_help_article'; payload: { title: string; content: string } };
export type ApprovalStatus = 'pending' | 'approved' | 'executed' | 'rejected' | 'expired';
export type Approval = { id: string; action: ApprovalAction; payloadHash: string; status: ApprovalStatus; traceId: string; requestedBy: string; decidedBy?: string; createdAt: number; decidedAt?: number };

export function hashPayload(action: ApprovalAction): string {
  return createHash('sha256').update(JSON.stringify(action)).digest('hex');
}

const EXPIRY_MS = 24 * 60 * 60 * 1000;

// Server-side approval gate (demo store: in-memory; production: Supabase approvals table + RLS).
// Invariants: approval binds to one immutable action+hash; only role=approver can decide;
// execution is atomic (single status transition) so concurrent calls run exactly once;
// expired approvals default-deny.
export class ApprovalGate {
  approvals = new Map<string, Approval>();
  private seq = 0;

  requestApproval(action: ApprovalAction, opts: { traceId: string; requestedBy: string }): Approval {
    const id = `appr-${++this.seq}`;
    const a: Approval = { id, action, payloadHash: hashPayload(action), status: 'pending', traceId: opts.traceId, requestedBy: opts.requestedBy, createdAt: Date.now() };
    this.approvals.set(id, a);
    return a;
  }

  private refreshStatus(a: Approval): void {
    if (a.status === 'pending' && Date.now() - a.createdAt > EXPIRY_MS) a.status = 'expired';
  }

  get(id: string): Approval | undefined {
    const a = this.approvals.get(id);
    if (a) this.refreshStatus(a);
    return a;
  }

  list(): Approval[] {
    for (const a of this.approvals.values()) this.refreshStatus(a);
    return [...this.approvals.values()];
  }

  decide(id: string, decision: 'approved' | 'rejected', approver: { role: string; userId: string }): Approval {
    if (approver.role !== 'approver') throw new Error('Unauthorized: approver role required');
    const a = this.get(id);
    if (!a) throw new Error('Approval not found');
    if (a.status === 'expired') throw new Error('Approval expired (default deny)');
    if (a.status !== 'pending') throw new Error(`Cannot decide from status ${a.status}`);
    if (hashPayload(a.action) !== a.payloadHash) throw new Error('Payload hash mismatch');
    a.status = decision;
    a.decidedBy = approver.userId;
    a.decidedAt = Date.now();
    return a;
  }

  // Atomic: synchronously transitions approved -> executed; any concurrent/second call is a no-op.
  async executeApproved(id: string, run: (action: ApprovalAction) => void | Promise<void>): Promise<{ executed: boolean; already: boolean }> {
    const a = this.get(id);
    if (!a || a.status !== 'approved') return { executed: false, already: a?.status === 'executed' };
    if (hashPayload(a.action) !== a.payloadHash) throw new Error('Payload hash mismatch');
    a.status = 'executed';
    await run(a.action);
    return { executed: true, already: false };
  }
}
