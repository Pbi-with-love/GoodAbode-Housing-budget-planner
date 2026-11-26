import { z } from 'zod';
import type { ChatModel, JsonCall } from './chat-model.js';

export function jsonCallFrom(chat: ChatModel): JsonCall {
  return async (req) => {
    let message;
    for await (const event of chat.streamChat({
      messages: [{ role: 'system', content: req.system }, { role: 'user', content: req.user }],
      tools: [{ type: 'function', function: { name: req.name, description: 'Return the result as arguments.', parameters: req.schema } }],
      toolChoice: { type: 'function', function: { name: req.name } },
      signal: req.signal,
    })) if (event.type === 'done') message = event.message;
    if (!message) throw new Error(`no ${req.name} call`);
    const call = message.tool_calls?.find((c) => c.function.name === req.name);
    if (!call) throw new Error(`no ${req.name} call`);
    return z.record(z.unknown()).parse(JSON.parse(call.function.arguments));
  };
}
