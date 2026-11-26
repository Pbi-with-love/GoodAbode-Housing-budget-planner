import { createHash } from 'node:crypto';
import { EMBEDDING_DIM } from '../../../src/modules/assistant/llm/embedder.js';
import type { EmbedTask, Embedder } from '../../../src/modules/assistant/llm/embedder.js';

export interface FakeEmbedder extends Embedder {
  calls: { texts: string[]; task: EmbedTask }[];
  /** Make the n-th (1-based) embed call reject. */
  failOnCall?: number;
}

function vectorFor(text: string): number[] {
  const seed = createHash('sha256').update(text).digest();
  const v = Array.from({ length: EMBEDDING_DIM }, (_, i) => seed[i % seed.length]! + 1 + (i % 7));
  // already unit length, like the real client
  const n = Math.hypot(...v);
  return v.map((x) => x / n);
}

export function fakeEmbedder(embedModel = 'm-embed'): FakeEmbedder {
  const fake: FakeEmbedder = {
    embedModel,
    calls: [],
    async embed(texts, task) {
      fake.calls.push({ texts, task });
      if (fake.failOnCall === fake.calls.length) throw new Error('quota');
      return texts.map(vectorFor);
    },
  };
  return fake;
}
