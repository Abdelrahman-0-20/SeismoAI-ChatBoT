import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { Approval } from './gate.ts';

// File-backed persistence (local durable fallback). Production: Supabase approvals table (see supabase/migrations/001_agent_schema.sql).
export function loadApprovals(path: string): Approval[] {
  try {
    const raw = readFileSync(path, 'utf8');
    const parsed = JSON.parse(raw) as Approval[];
    return Array.isArray(parsed) ? parsed : [];
  } catch { return []; }
}

export function saveApprovals(path: string, list: Approval[]): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path + '.tmp', JSON.stringify(list, null, 2), 'utf8');
  writeFileSync(path, readFileSync(path + '.tmp', 'utf8'), 'utf8');
}

export type PublishedDoc = { title: string; content: string; approvalId: string };
export function loadPublishedDocs(path: string): PublishedDoc[] {
  try { const parsed = JSON.parse(readFileSync(path, 'utf8')) as PublishedDoc[]; return Array.isArray(parsed) ? parsed : []; } catch { return []; }
}
export function savePublishedDocs(path: string, docs: PublishedDoc[]): void {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, JSON.stringify(docs, null, 2), 'utf8');
}
