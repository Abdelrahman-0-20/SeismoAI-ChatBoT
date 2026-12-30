export type Span = { agent: string; model?: string; latencyMs: number; inTokens: number; outTokens: number; costUsd: number; status: 'success' | 'failure' | 'partial' | 'escalated'; toolsCalled: string[] };
export type RunSummary = { totalCostUsd: number; totalLatencyMs: number; agentsRun: string[]; status: string };

export class Tracer {
  private spans = new Map<string, Span[]>();
  async log(traceId: string, span: Span): Promise<void> {
    const list = this.spans.get(traceId) ?? [];
    list.push(span);
    this.spans.set(traceId, list);
  }
  getRunSummary(traceId: string): RunSummary {
    const list = this.spans.get(traceId) ?? [];
    return {
      totalCostUsd: list.reduce((s, x) => s + x.costUsd, 0),
      totalLatencyMs: list.reduce((s, x) => s + x.latencyMs, 0),
      agentsRun: list.map((x) => x.agent),
      status: list.some((x) => x.status === 'failure') ? 'failure' : 'success',
    };
  }
  breakerOpen(): boolean {
    const failures = [...this.spans.values()].flat().filter((s) => s.status === 'failure').length;
    return failures >= 3;
  }
}
