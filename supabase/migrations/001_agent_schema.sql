-- SeismoAI assistant — Milestone D (persistence) schema
-- Apply in Supabase SQL editor / CLI. Production uses pgvector embeddings;
-- the InMemoryRetriever (apps/agent/src/rag/retrieve.ts) mirrors these filters locally.

create extension if not exists vector;

create table if not exists documents (
  id uuid primary key default gen_random_uuid(),
  title text not null,
  source text not null,
  visibility text not null check (visibility in ('public','internal')),
  created_at timestamptz not null default now()
);

create table if not exists chunks (
  id uuid primary key default gen_random_uuid(),
  doc_id uuid not null references documents(id) on delete cascade,
  chunk_index int not null,
  text text not null,
  embedding vector(1536),
  tsv tsvector generated always as (to_tsvector('english', text)) stored,
  constraint chunks_doc_index_unique unique (doc_id, chunk_index)
);
create index if not exists chunks_embedding_ivfflat on chunks using ivfflat (embedding vector_cosine_ops) with (lists = 100);
create index if not exists chunks_tsv_gin on chunks using gin (tsv);

create table if not exists approvals (
  id text primary key,
  kind text not null default 'publish_help_article',
  payload_json jsonb not null,
  payload_hash text not null,
  status text not null check (status in ('pending','approved','rejected','executed','expired')),
  trace_id text,
  requested_by text,
  decided_by text,
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create table if not exists audit_logs (
  id uuid primary key default gen_random_uuid(),
  approval_id text references approvals(id),
  event text not null,
  actor text,
  details jsonb,
  created_at timestamptz not null default now()
);

create table if not exists conversations (
  id uuid primary key default gen_random_uuid(),
  user_id text,
  created_at timestamptz not null default now()
);
create table if not exists messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references conversations(id) on delete cascade,
  role text not null check (role in ('user','assistant','system')),
  content text not null,
  created_at timestamptz not null default now()
);

-- RLS: public role reads public docs only; staff/approver via service role or policy on auth.jwt role.
alter table documents enable row level security;
alter table chunks enable row level security;
alter table approvals enable row level security;
create policy public_read_public_docs on documents for select using (visibility = 'public');
create policy public_read_public_chunks on chunks for select using (exists (select 1 from documents d where d.id = chunks.doc_id and d.visibility = 'public'));

-- Production access control lives in the API layer (server-side session -> role); 
-- the service role key is server-only and never exposed to the browser.
