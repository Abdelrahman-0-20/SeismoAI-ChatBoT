import type { DocumentRetriever, Session as RSession, RetrievalResult } from '../rag/retrieve.ts';
import type { Approval } from '../approvals/gate.ts';

// Supabase wiring (production). All access is server-side with the service role key;
// the browser never receives keys. When env is missing, callers fall back to local stores.
export type SupabaseEnv = { url?: string; serviceKey?: string };

export function supabaseConfigured(env: SupabaseEnv = process.env as SupabaseEnv): boolean {
  return Boolean(env.url && env.serviceKey);
}

export class SupabaseRetriever implements DocumentRetriever {
  env: SupabaseEnv;
  constructor(env: SupabaseEnv = process.env as SupabaseEnv) { this.env = env; }
  async retrieve(_query: string, _k: number, _session: RSession): Promise<RetrievalResult> {
    if (!supabaseConfigured(this.env)) throw new Error('Supabase not configured');
    // TODO(production): pgvector cosine + full-text hybrid via PostgREST RPC (see migration 001).
    throw new Error('SupabaseRetriever: wire PostgREST RPC in production deployment');
  }
}

export class SupabaseApprovalStore {
  env: SupabaseEnv;
  constructor(env: SupabaseEnv = process.env as SupabaseEnv) { this.env = env; }
  async listApprovals(): Promise<Approval[]> {
    if (!supabaseConfigured(this.env)) throw new Error('Supabase not configured');
    throw new Error('SupabaseApprovalStore: wire PostgREST in production deployment');
  }
}
