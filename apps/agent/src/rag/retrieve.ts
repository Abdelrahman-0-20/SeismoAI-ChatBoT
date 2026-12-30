import type { Visibility } from './ingest.ts';

export type Session = { role: 'public' | 'staff'; userId: string };
export type RetrievedChunk = { text: string; docTitle: string; score: number };
export type RetrievalResult = { chunks: RetrievedChunk[]; confidence: number };

export interface DocumentRetriever {
  retrieve(query: string, k: number, session: Session): Promise<RetrievalResult>;
}

// Milestone A local implementation (TF-IDF cosine, zero network).
// Production wiring: same interface backed by Supabase pgvector + full-text hybrid search.
// RLS rule (enforced here, mirrored by Supabase policies in production):
//   public session -> public docs only; staff session -> all docs.
export class InMemoryRetriever implements DocumentRetriever {
  private docs: { id: string; title: string; visibility: Visibility }[] = [];
  private chunks: { docId: string; docTitle: string; visibility: Visibility; index: number; text: string }[] = [];
  private seq = 0;

  addDoc(doc: { title: string; source: string; visibility: Visibility; text: string }): string {
    const id = `doc-${++this.seq}`;
    this.docs.push({ id, title: doc.title, visibility: doc.visibility });
    return id;
  }

  addChunk(docId: string, docTitle: string, visibility: Visibility, index: number, text: string): void {
    this.chunks.push({ docId, docTitle, visibility, index, text });
  }

  async retrieve(query: string, k: number, session: Session): Promise<RetrievalResult> {
    const allowed = this.chunks.filter((c) => session.role === 'staff' || c.visibility === 'public');
    if (allowed.length === 0) return { chunks: [], confidence: 0 };
    const qTokens = tokenize(query);
    const df = new Map<string, number>();
    const cTokens = allowed.map((c) => tokenize(c.text));
    for (const toks of cTokens) for (const t of new Set(toks)) df.set(t, (df.get(t) ?? 0) + 1);
    const n = allowed.length;
    const idf = (t: string): number => Math.log((n + 1) / ((df.get(t) ?? 0) + 1)) + 1;
    // Content-term coverage: fraction of non-stopword query terms present in the chunk.
    // (TF-IDF IDF is unstable on small local corpora; production uses pgvector embeddings.)
    const STOP = new Set(['the','a','an','does','can','will','when','what','how','is','are','do','of','for','to','in','on','it','this','that','and','or','next','happen','happens','occur','occurs','about','with','from','mean','means','tell','me']);
    const qTerms = [...new Set(qTokens.filter((t) => !STOP.has(t)))];
    const scored = allowed.map((c, i) => {
      if (qTerms.length === 0) return { text: c.text, docTitle: c.docTitle, score: 0 };
      const present = new Set(cTokens[i]);
      const hits = qTerms.filter((t) => present.has(t));
      const hit = hits.length;
      // A single common word (e.g. 'news') must not equal topic match.
      const singleStrong = hit === 1 && hits[0].length >= 9;
      const factor = hit >= 2 || singleStrong ? 1 : 0;
      return { text: c.text, docTitle: c.docTitle, score: factor * (hit / qTerms.length) };
    }).sort((a, b) => b.score - a.score);
    const top = scored[0]?.score ?? 0;
    if (top < 0.3) return { chunks: [], confidence: top };
    return { chunks: scored.slice(0, k).filter((s) => s.score > 0), confidence: top };
  }
}

function tokenize(s: string): string[] {
  return s.toLowerCase().split(/[^a-z0-9]+/).filter((t) => t.length > 2).map((t) => (t.length > 3 && t.endsWith('s') && !t.endsWith('ss') ? t.slice(0, -1) : t));
}
function dot(a: Map<string, number>, b: Map<string, number>): number {
  let s = 0; for (const [t, v] of a) s += v * (b.get(t) ?? 0); return s;
}
function norm(a: Map<string, number>): number { let s = 0; for (const v of a.values()) s += v * v; return Math.sqrt(s); }
