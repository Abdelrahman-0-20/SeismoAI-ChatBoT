export type ChatMessage = { role: 'system' | 'user' | 'assistant'; content: string };
export type ChatResult = { text: string; toolCalls: unknown[]; usage: { inTokens: number; outTokens: number; costUsd: number }; model: string };

export class LlmUnavailable extends Error { constructor(msg: string) { super(msg); this.name = 'LlmUnavailable'; } }
export class ProviderError extends Error { constructor(msg: string) { super(msg); this.name = 'ProviderError'; } }

export interface LlmProvider {
  name: string;
  chat(msgs: ChatMessage[]): Promise<{ text: string; inTokens: number; outTokens: number }>;
}

export class FakeProvider implements LlmProvider {
  fail: boolean;
  text: string;
  name: string;
  constructor(name: string, fail: boolean, text = 'fake answer') { this.name = name; this.fail = fail; this.text = text; }
  async chat(_msgs: ChatMessage[]): Promise<{ text: string; inTokens: number; outTokens: number }> {
    if (this.fail) throw new ProviderError('provider unavailable');
    return { text: this.text, inTokens: 100, outTokens: 50 };
  }
}

const PRICE_IN_PER_1K = 0.01;
const PRICE_OUT_PER_1K = 0.03;

export function createChat(opts: { providers: LlmProvider[] }): (msgs: ChatMessage[]) => Promise<ChatResult> {
  return async (msgs: ChatMessage[]): Promise<ChatResult> => {
    for (const p of opts.providers) {
      try {
        const r = await p.chat(msgs);
        const cost = (r.inTokens / 1000) * PRICE_IN_PER_1K + (r.outTokens / 1000) * PRICE_OUT_PER_1K;
        return { text: r.text, toolCalls: [], usage: { inTokens: r.inTokens, outTokens: r.outTokens, costUsd: cost }, model: p.name };
      } catch { continue; }
    }
    throw new LlmUnavailable('All LLM providers failed');
  };
}

// Real providers (server-side only; keys from env, never sent to the browser).
export function openAiProvider(apiKey: string, model = 'gpt-4o-mini'): LlmProvider {
  return { name: model, async chat(msgs: ChatMessage[]) {
    if (!apiKey) throw new ProviderError('missing api key');
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST', headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: msgs }),
    });
    if (!res.ok) throw new ProviderError('openai http error');
    const j = (await res.json()) as { choices: { message: { content: string } }[]; usage: { prompt_tokens: number; completion_tokens: number } };
    return { text: j.choices[0].message.content, inTokens: j.usage.prompt_tokens, outTokens: j.usage.completion_tokens };
  } };
}

export function claudeProvider(apiKey: string, model = 'claude-haiku-4-5'): LlmProvider {
  return { name: model, async chat(msgs: ChatMessage[]) {
    if (!apiKey) throw new ProviderError('missing api key');
    const res = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST', headers: { 'x-api-key': apiKey, 'anthropic-version': '2023-06-01', 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, max_tokens: 1024, messages: msgs.filter((m) => m.role !== 'system'), system: msgs.find((m) => m.role === 'system')?.content }),
    });
    if (!res.ok) throw new ProviderError('claude http error');
    const j = (await res.json()) as { content: { text: string }[]; usage: { input_tokens: number; output_tokens: number } };
    return { text: j.content[0].text, inTokens: j.usage.input_tokens, outTokens: j.usage.output_tokens };
  } };
}

export function ollamaProvider(baseUrl = 'http://localhost:11434', model = 'llama3:latest'): LlmProvider {
  return { name: `ollama/${model}`, async chat(msgs: ChatMessage[]) {
    const res = await fetch(`${baseUrl}/api/chat`, {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ model, messages: msgs, stream: false }),
    });
    if (!res.ok) throw new ProviderError('ollama http error');
    const j = (await res.json()) as { message: { content: string }; prompt_eval_count?: number; eval_count?: number };
    return { text: j.message.content, inTokens: j.prompt_eval_count ?? 100, outTokens: j.eval_count ?? 50 };
  } };
}

export type ProviderChoice = 'ollama' | 'openai' | 'claude';

export function providersFor(choice: ProviderChoice, env: Record<string, string | undefined> = process.env): LlmProvider[] {
  if (choice === 'ollama') return [ollamaProvider(env.OLLAMA_BASE_URL ?? 'http://localhost:11434', env.OLLAMA_MODEL ?? 'llama3:latest')];
  if (choice === 'claude') return [claudeProvider(env.ANTHROPIC_API_KEY ?? ''), claudeProvider(env.ANTHROPIC_API_KEY ?? '', 'claude-sonnet-4-5')];
  return [openAiProvider(env.OPENAI_API_KEY ?? ''), openAiProvider(env.OPENAI_API_KEY ?? '', 'gpt-4o')];
}

export function createEnvChat(env: Record<string, string | undefined> = process.env): (msgs: ChatMessage[]) => Promise<ChatResult> {
  const raw = (env.LLM_PROVIDER ?? 'openai').toLowerCase() as ProviderChoice;
  const choice: ProviderChoice = (['ollama', 'openai', 'claude'] as ProviderChoice[]).includes(raw) ? raw : 'openai';
  const providers = providersFor(choice, env);
  return createChat({ providers });
}
