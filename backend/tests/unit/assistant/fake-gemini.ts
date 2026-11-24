import { createHash } from 'node:crypto';
import { EMBEDDING_DIM, normalize } from '../../../src/modules/assistant/gemini.client.js';
import type { EmbedTask, GeminiClient } from '../../../src/modules/assistant/gemini.client.js';

export interface FakeGemini extends GeminiClient {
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

export function fakeGemini(embedModel = 'm-embed'): FakeGemini {
  const fake: FakeGemini = {
    embedModel,
    calls: [],
    async embed(texts, task) {
      fake.calls.push({ texts, task });
      if (fake.failOnCall === fake.calls.length) throw new Error('quota');
      return texts.map(vectorFor);
    },
    streamChat() {
      throw new Error('streamChat is implemented in slice 03');
    },
  };
  return fake;
}
