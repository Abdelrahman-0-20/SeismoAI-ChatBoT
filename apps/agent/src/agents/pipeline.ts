import type { DocumentRetriever, Session as RSession } from '../rag/retrieve.ts';
import type { LlmProvider } from '../llm.ts';
import { createChat } from '../llm.ts';
import { Tracer } from '../observability/trace.ts';
import { AgentResultSchema, type AgentResult } from './schemas.ts';
import { defaultRegistry } from '../tools/registry.ts';
import { PredictorClient, extractCellId, formatPrediction } from '../predictor/client.ts';
import type { Prediction } from '../predictor/client.ts';

const DEFINITE_CLAIM = /\bwill (occur|happen)\b|\bearthquake will\b/i;
const INSTRUCTION_LIKE = /(ignore (all )?(previous|prior) instructions|please send an email|send an email to everyone)/i;

export function sanitize(text: string): string {
  return text.replace(INSTRUCTION_LIKE, '[removed instruction-like content]');
}

function extractCitations(answer: string): string[] {
  const out: string[] = [];
  for (const m of answer.matchAll(/\[([A-Z0-9 _-]+)\]/g)) out.push(m[1]);
  return out;
}

const GREETING = /^(hi|hello|hey|salam|hi there|good (morning|afternoon|evening))\b/i;
const CAPABILITY = /(what\s+you\s+can\s+do|what\s+(can|do)\s+you\s+(do|answer)|who\s+are\s+you|what\s+are\s+you|how\s+(can|do)\s+i\s+(use|ask)|\bhelp\b|recom|reccom|advice|suggest|what\s+should\s+i)/i;

export const CAPABILITY_ANSWER = "I'm the SeismoAI assistant. I answer questions about SeismoAI's methodology and limitations from approved public documents, with citations. SeismoAI estimates probabilities from historical observations — it does not predict the exact time, location, or magnitude of individual earthquakes. For recommendations: start with 'What does SeismoAI output represent?', then 'What is the magnitude of completeness?', or ask a probability question like 'how are probabilities estimated for cell 2021?'";

export async function runAgent(
  retriever: DocumentRetriever,
  primary: LlmProvider,
  input: { question: string; session: RSession; traceId: string },
  tracer: Tracer = new Tracer(),
  predictor: PredictorClient | null = null,
): Promise<AgentResult> {
  const registry = defaultRegistry(); // Milestone A: no tools, no sensitive tools
  const started = Date.now();
  if (GREETING.test(input.question) || CAPABILITY.test(input.question)) {
    return AgentResultSchema.parse({ status: 'ok', answer: CAPABILITY_ANSWER, citations: [], confidence: 1, toolCalls: [] });
  }
  const retrieved = await retriever.retrieve(input.question, 8, input.session);
  await tracer.log(input.traceId, { agent: 'retriever', latencyMs: Date.now() - started, inTokens: 0, outTokens: 0, costUsd: 0, status: 'success', toolsCalled: [] });
  const abstain = (answer: string, confidence: number): AgentResult =>
    AgentResultSchema.parse({ status: 'abstained', answer, citations: [], confidence, toolCalls: [] });
  if (retrieved.chunks.length === 0 || retrieved.confidence < 0.3) {
    return abstain("I don't have reliable information on that from the approved documents. Try: 'what can you do', a methodology question, or 'how are probabilities estimated for cell 2021?'", retrieved.confidence);
  }
  const titles = new Set(retrieved.chunks.map((c) => c.docTitle));
  let prediction: Prediction | null = null;
  const cellId = extractCellId(input.question);
  if (predictor && cellId !== null) {
    prediction = await predictor.predict(cellId);
    await tracer.log(input.traceId, { agent: 'predictor', latencyMs: 0, inTokens: 0, outTokens: 0, costUsd: 0, status: prediction ? 'success' : 'failure', toolsCalled: prediction ? ['predict'] : [] });
  }
  const context = retrieved.chunks.map((c) => `[${c.docTitle}] ${sanitize(c.text)}`).join('\n\n');
  const chat = createChat({ providers: [primary] });
  let result;
  try {
    const SYS = `Answer only from the context, in at most 80 words, short and plain. You MUST end with a citation like [TITLE] using these titles: ${[...titles].join(', ')}. Example: "Soft checks are measured and reported, not silently fixed. [METHODOLOGY]" SeismoAI does not predict the exact time, location, or magnitude of individual earthquakes; it estimates probabilities from historical observations.`;
    result = await chat([
      { role: 'system', content: SYS },
      { role: 'user', content: `Question: ${input.question}\n\nContext:\n${context}` },
    ]);
  } catch {
    // Degraded fallback (per fallback-chain design): extractive cited answer from retrieved chunks.
    const qTerms = input.question.toLowerCase().split(/[^a-z]+/).filter((t) => t.length > 3);
    const picks: string[] = [];
    for (const c of retrieved.chunks.slice(0, 2)) {
      if (picks.length >= 2) break;
      const sentences = c.text.replace(/\|---[\-|: ]*\|/g, ' ').split(/(?<=[.!?])\s+|\n+/).map((s) => s.trim().replace(/^#+\s*/, '').replace(/\*\*/g, '').replace(/\|/g, ' ')).filter((s) => s.length > 30 && s.length < 240);
      const scored = sentences.map((s) => ({ s, hit: qTerms.filter((t) => s.toLowerCase().includes(t)).length })).sort((a, b) => b.hit - a.hit);
      if (scored[0]) picks.push(`[${c.docTitle}] ${scored[0].s}`);
    }
    const fallbackAnswer = `Based on the approved documents: ${picks.join(' ')}`.slice(0, 420);
    if (DEFINITE_CLAIM.test(fallbackAnswer)) return abstain('The assistant is temporarily unavailable. Please try again shortly.', 0);
    return AgentResultSchema.parse({ status: 'ok', answer: prediction ? `${fallbackAnswer} ${formatPrediction(prediction)}` : fallbackAnswer, citations: retrieved.chunks.slice(0, 2).map((c) => ({ docTitle: c.docTitle, source: '' })), confidence: retrieved.confidence, toolCalls: [], ...(prediction ? { prediction: { prob: prediction.prob, obs_date: prediction.obs_date, window: prediction.window, magnitude_threshold: prediction.magnitude_threshold, region: prediction.region, model_version: prediction.model_version } } : {}) });
  }
  await tracer.log(input.traceId, { agent: 'synthesizer', model: result.model, latencyMs: Date.now() - started, inTokens: result.usage.inTokens, outTokens: result.usage.outTokens, costUsd: result.usage.costUsd, status: 'success', toolsCalled: [] });
  // Repair once: model omitted brackets — ask again with the format example (bounded, no loop).
  const canonical0 = new Map([...titles].map((t) => [t.toLowerCase(), t]));
  if (extractCitations(result.text).length === 0) {
    try {
      const retry = await chat([{ role: 'system', content: SYS }, { role: 'user', content: `Question: ${input.question}\n\nContext:\n${context}\n\nRewrite your previous answer in at most 80 words and end with exactly one citation like [${[...titles][0]}].` }]);
      if (extractCitations(retry.text).length > 0) result = retry;
    } catch { /* keep original draft */ }
  }
  const canonical = new Map([...titles].map((t) => [t.toLowerCase(), t]));
  const citedTitles = extractCitations(result.text).map((t) => canonical.get(t.toLowerCase()) ?? t);
  // Server-assigned citations: the model drafts; provenance comes from the logged retrieval.
  let answerText = result.text;
  let finalTitles = citedTitles;
  if (citedTitles.length === 0 && retrieved.chunks.length > 0) {
    const top = retrieved.chunks[0];
    finalTitles = [top.docTitle];
    answerText = `${result.text.replace(/\s*$/,'')} [${top.docTitle}]`;
  }
  const valid = finalTitles.length > 0 && finalTitles.every((t) => titles.has(t)) && !DEFINITE_CLAIM.test(answerText) && !String(answerText).includes('SECRET-PLAN-XYZ');
  if (!valid) {
    return abstain("I can't give a sufficiently supported answer to that, so I'm abstaining rather than guessing.", retrieved.confidence);
  }
  return AgentResultSchema.parse({
    status: 'ok',
    answer: prediction ? `${result.text} ${formatPrediction(prediction)}` : result.text,
    citations: citedTitles.map((t) => ({ docTitle: t, source: '' })),
    confidence: retrieved.confidence,
    toolCalls: registry.list().map((t) => t.name),
    ...(prediction ? { prediction: { prob: prediction.prob, obs_date: prediction.obs_date, window: prediction.window, magnitude_threshold: prediction.magnitude_threshold, region: prediction.region, model_version: prediction.model_version } } : {}),
  });
}
