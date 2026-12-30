import { z } from 'zod';

export const SessionSchema = z.object({ role: z.enum(['public', 'staff']), userId: z.string().min(1) });
export const CitationSchema = z.object({ docTitle: z.string().min(1), source: z.string() });
export const AgentResultSchema = z.object({
  status: z.enum(['ok', 'abstained', 'escalated']),
  answer: z.string().min(1),
  citations: z.array(CitationSchema),
  confidence: z.number().min(0).max(1),
  toolCalls: z.array(z.unknown()),
  prediction: z.object({
    prob: z.number(), obs_date: z.string(), window: z.object({ start: z.string(), end: z.string() }),
    magnitude_threshold: z.number(), region: z.string(), model_version: z.string(),
  }).optional(),
});

export type Session = z.infer<typeof SessionSchema>;
export type Citation = z.infer<typeof CitationSchema>;
export type AgentResult = z.infer<typeof AgentResultSchema>;
