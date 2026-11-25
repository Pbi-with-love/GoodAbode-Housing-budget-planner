import type { Content, FunctionDeclaration } from '@google/genai';
export const EMBEDDING_DIM = 1536;
export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
export interface ChatRequest { system: string; contents: Content[]; tools: FunctionDeclaration[]; signal?: AbortSignal; forceText?: boolean }
export type ChatEvent = { type: 'text'; text: string } | { type: 'done'; content: Content; finishReason?: string };
export interface GeminiClient {
  readonly embedModel: string;
  /** One unit-length vector of EMBEDDING_DIM per input, same order. */
  embed(texts: string[], task: EmbedTask): Promise<number[][]>;
  streamChat(req: ChatRequest): AsyncIterable<ChatEvent>;
}
export function normalize(v: number[]): number[] {
  const n = Math.hypot(...v);
  return n === 0 ? v : v.map((x) => x / n);
}
