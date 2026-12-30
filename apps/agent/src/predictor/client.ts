export type Prediction = {
  prob: number;
  model_version: string;
  obs_date: string;
  window: { start: string; end: string };
  magnitude_threshold: number;
  horizon_days: number;
  region: string;
  cell_id: number;
  data_freshness: string;
  disclaimer: string;
};

// PredictorClient: calls the Python SeismoAI service. Returns null when unavailable (never throws).
export class PredictorClient {
  baseUrl: string;
  constructor(baseUrl = 'http://127.0.0.1:8000') { this.baseUrl = baseUrl; }
  async predict(cellId: number): Promise<Prediction | null> {
    try {
      const res = await fetch(`${this.baseUrl}/predict`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cell_id: cellId }),
      });
      if (!res.ok) return null;
      const j = (await res.json()) as Prediction;
      if (typeof j.prob !== 'number' || !j.obs_date || !j.window) return null;
      return j;
    } catch { return null; }
  }
}

export function extractCellId(question: string): number | null {
  const m = /cell\s+(\d+)/i.exec(question);
  return m ? Number(m[1]) : null;
}

export function formatPrediction(p: Prediction): string {
  return `Snapshot score: ${(p.prob * 100).toFixed(1)}% probability of at least one M${p.magnitude_threshold} event in cell ${p.cell_id} (${p.region}) during ${p.window.start} to ${p.window.end} (observed ${p.obs_date}, model ${p.model_version}). This is a historical activity indicator from ${p.obs_date}, not a live forecast. ${p.disclaimer}`;
}
