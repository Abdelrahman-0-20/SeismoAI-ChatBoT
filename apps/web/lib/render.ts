export type RenderResult = { status: 'ok' | 'abstained' | 'escalated'; answer: string; citations: { docTitle: string; source: string }[]; confidence: number };

export const DISCLAIMER = 'SeismoAI estimates probabilities from historical observations. It does not predict the exact time, location, or magnitude of individual earthquakes.';

export function escapeHtml(s: string): string {
  return s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
}

export function renderAnswerHtml(r: RenderResult): string {
  const banner = `<div class="disclaimer">${escapeHtml(DISCLAIMER)}</div>`;
  if (r.status !== 'ok') {
    return `${banner}<p class="abstained">${escapeHtml(r.answer)}</p>`;
  }
  const cites = r.citations.map((c) => `<li>${escapeHtml(c.docTitle)}</li>`).join('');
  return `${banner}<p>${escapeHtml(r.answer)}</p><ul class="citations">${cites}</ul>`;
}
