export const EMBEDDING_DIM = 1536;
export type EmbedTask = 'RETRIEVAL_DOCUMENT' | 'RETRIEVAL_QUERY';
export interface Embedder {
  readonly embedModel: string;
  /** One unit-length vector of EMBEDDING_DIM per input, same order. */
  embed(texts: string[], task: EmbedTask): Promise<number[][]>;
}
export function normalize(v: number[]): number[] {
  const n = Math.hypot(...v);
  return n === 0 ? v : v.map((x) => x / n);
}
