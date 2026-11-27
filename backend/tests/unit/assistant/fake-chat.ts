import type { AssistantMessage, ChatEvent, ChatModel, ChatRequest, ToolCall } from '../../../src/modules/assistant/llm/chat-model.js';

export interface FakeChat extends ChatModel {
  /** Scripted chat: the n-th streamChat call yields rounds[n - 1]. */
  rounds: ChatEvent[][];
  requests: ChatRequest[];
  /** Make the n-th (1-based) round throw after its first event. */
  failOnRound?: number;
}

export function fakeChat(): FakeChat {
  const fake: FakeChat = {
    rounds: [],
    requests: [],
    async *streamChat(req) {
      fake.requests.push(req);
      const round = fake.requests.length;
      const events = fake.rounds[round - 1] ?? [];
      for (const [i, e] of events.entries()) {
        yield e;
        if (i === 0 && fake.failOnRound === round) throw new Error('chat model down');
      }
    },
  };
  return fake;
}

export const say = (text: string): ChatEvent => ({ type: 'text', text });
export const done = (message: AssistantMessage, finishReason?: string): ChatEvent =>
  finishReason === undefined ? { type: 'done', message } : { type: 'done', message, finishReason };
export const assistant = (content: string | null, ...calls: ToolCall[]): AssistantMessage => ({
  role: 'assistant',
  content,
  ...(calls.length && { tool_calls: calls }),
});
export const call = (name: string, args: object | string, id = 'c0'): ToolCall => ({
  id,
  type: 'function',
  function: { name, arguments: typeof args === 'string' ? args : JSON.stringify(args) },
});
