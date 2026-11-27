import type { ChatEvent, ChatModel, ChatRequest, ToolCall } from './chat-model.js';

const EFFORTS = ['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max'];

export function createHostingerChat(opts: { apiKey: string; model: string; reasoningEffort: string; baseUrl?: string }): ChatModel {
  if (!EFFORTS.includes(opts.reasoningEffort)) throw new Error(`Unknown CHAT_REASONING_EFFORT: ${opts.reasoningEffort}`);
  const base = opts.baseUrl ?? 'https://router.hostinger.com/v1';

  async function* streamChat(req: ChatRequest): AsyncGenerator<ChatEvent> {
    const body = {
      model: opts.model,
      stream: true,
      reasoning_effort: opts.reasoningEffort,
      messages: req.messages,
      ...(req.tools.length ? { tools: req.tools } : {}),
      ...(req.toolChoice ? { tool_choice: req.toolChoice } : {}),
    };
    const res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${opts.apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: req.signal,
    });
    if (!res.ok) {
      const snippet = await res.text().then((t) => t.slice(0, 300), () => '');
      throw Object.assign(
        new Error(`Hostinger AI Router HTTP ${res.status}: ${snippet}. Check AI Router credits / key limits.`),
        { status: res.status },
      );
    }

    let text = '';
    let finish: string | undefined;
    const calls: { id?: string; name?: string; args: string }[] = [];
    const decoder = new TextDecoder();
    let buf = '';
    let ended = false;

    // Returns text delta for one line, or sets ended on [DONE].
    const handle = (line: string): string | undefined => {
      if (!line.startsWith('data:')) return undefined;
      const data = line.slice(5).trim();
      if (data === '[DONE]') { ended = true; return undefined; }
      const j = JSON.parse(data);
      if (j.error) throw new Error(`Hostinger AI Router stream error: ${j.error.message ?? JSON.stringify(j.error)}`);
      const ch = j.choices?.[0];
      if (!ch) return undefined;
      for (const t of ch.delta?.tool_calls ?? []) {
        const c = (calls[t.index ?? 0] ??= { args: '' });
        c.id ??= t.id;
        c.name ??= t.function?.name;
        c.args += t.function?.arguments ?? '';
      }
      if (ch.finish_reason) finish = ch.finish_reason;
      const d = ch.delta?.content;
      return typeof d === 'string' && d ? d : undefined;
    };

    const lines = async function* () {
      for await (const part of res.body as unknown as AsyncIterable<Uint8Array>) {
        buf += decoder.decode(part, { stream: true });
        const split = buf.split('\n');
        buf = split.pop()!;
        yield* split;
      }
      if (buf) yield buf;
    };
    for await (const line of lines()) {
      const d = handle(line.replace(/\r$/, ''));
      if (d) { text += d; yield { type: 'text', text: d }; }
      if (ended) break;
    }

    const tool_calls: ToolCall[] = [];
    calls.forEach((c, i) => {
      if (!c) return;
      tool_calls.push({ id: c.id ?? `call_${i}`, type: 'function', function: { name: c.name ?? '', arguments: c.args || '{}' } });
    });
    yield {
      type: 'done',
      message: { role: 'assistant', content: text || null, ...(tool_calls.length ? { tool_calls } : {}) },
      ...(finish ? { finishReason: finish } : {}),
    };
  }

  return { streamChat };
}
