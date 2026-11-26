import { createHash } from 'node:crypto';
import { EMBEDDING_DIM, normalize } from '../../../src/modules/assistant/llm/gemini.client.js';
import type { ChatEvent, ChatRequest, EmbedTask, GeminiClient } from '../../../src/modules/assistant/llm/gemini.client.js';

export interface FakeGemini extends GeminiClient {
  calls: { texts: string[]; task: EmbedTask }[];
  /** Make the n-th (1-based) embed call reject. */
  failOnCall?: number;
  /** Scripted chat: the n-th streamChat call yields chatRounds[n - 1]. */
  chatRounds: ChatEvent[][];
  chatRequests: ChatRequest[];
  /** Make the n-th (1-based) chat round throw after its first event. */
  failChatOnRound?: number;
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
    chatRounds: [],
    chatRequests: [],
    async embed(texts, task) {
      fake.calls.push({ texts, task });
      if (fake.failOnCall === fake.calls.length) throw new Error('quota');
      return texts.map(vectorFor);
    },
    async *streamChat(req) {
      fake.chatRequests.push(req);
      const round = fake.chatRequests.length;
      const events = fake.chatRounds[round - 1] ?? [];
      for (const [i, e] of events.entries()) {
        yield e;
        if (i === 0 && fake.failChatOnRound === round) throw new Error('gemini down');
      }
    },
  };
  return fake;
}
