'use client';
import { useState } from 'react';
import { DISCLAIMER } from '../../lib/render';

type ChatResult = { status: 'ok' | 'abstained' | 'escalated'; answer: string; citations: { docTitle: string; source: string }[]; confidence: number };

export default function ChatPage() {
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<ChatResult | null>(null);
  async function ask(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    try {
      const res = await fetch('/api/chat', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ question: q }) });
      setResult(await res.json());
    } finally { setBusy(false); }
  }
  return (
    <main style={{ maxWidth: 760, margin: '2rem auto', padding: '0 1rem', fontFamily: 'sans-serif' }}>
      <div className="disclaimer">{DISCLAIMER}</div>
      <h1>SeismoAI Assistant</h1>
      <p>Ask about SeismoAI methodology and limitations. Answers cite approved documents; the assistant abstains when unsure.</p>
      <form onSubmit={ask}>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Can SeismoAI predict when the next earthquake will happen?" style={{ width: '70%' }} />
        <button disabled={busy} type="submit">{busy ? 'Thinking…' : 'Ask'}</button>
      </form>
      {busy ? <p aria-live="polite">Status: retrieving and validating…</p> : null}
      {result && result.status === 'ok' ? (
        <section>
          <p>{result.answer}</p>
          <ul>{result.citations.map((c) => <li key={c.docTitle}>{c.docTitle}</li>)}</ul>
        </section>
      ) : null}
      {result && result.status !== 'ok' ? <p>{result.answer}</p> : null}
    </main>
  );
}
