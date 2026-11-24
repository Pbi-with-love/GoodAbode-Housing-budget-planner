export const EMBEDDING_DIM = 1536;
export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
export interface ChatRequest {
  system: string;
  turns: { role: 'user' | 'model'; text: string }[];
  tools: { name: string; description: string; parameters: object }[];
}
export type ChatEvent =
  | { type: 'text'; text: string }
  | { type: 'tool_call'; name: string; args: unknown }
  | { type: 'done' };
export interface GeminiClient {
  readonly embedModel: string;
  /** One unit-length vector of EMBEDDING_DIM per input, same order. */
  embed(texts: string[], task: EmbedTask): Promise<number[][]>;
  /** Slice 03. */
  streamChat(req: ChatRequest): AsyncIterable<ChatEvent>;
}
export function normalize(_v: number[]): number[] {
  throw new Error('not implemented');
}
