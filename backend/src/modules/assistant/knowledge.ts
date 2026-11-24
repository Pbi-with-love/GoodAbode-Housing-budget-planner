export type KnowledgeChunk = {
  source: string;
  chunk_index: number;
  title: string;
  heading: string | null;
  url: string | null;
  text: string;
};
export function parseFaq(_source: string, _markdown: string): KnowledgeChunk[] {
  throw new Error('not implemented');
}
export function loadFaqDir(_dir: string): Promise<KnowledgeChunk[]> {
  throw new Error('not implemented');
}
