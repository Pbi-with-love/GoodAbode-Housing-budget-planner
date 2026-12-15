export interface EmbeddingTrigger {
  requestRefresh(): void;
}

export const noEmbeddingTrigger: EmbeddingTrigger = { requestRefresh() {} };
