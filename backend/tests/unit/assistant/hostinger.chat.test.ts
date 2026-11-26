import type { Content, FunctionDeclaration } from '@google/genai';
import { createHostingerChat } from '../../../src/modules/assistant/llm/hostinger.chat.js';
import type { ChatEvent, ChatRequest } from '../../../src/modules/assistant/llm/gemini.client.js';
import { chunk, sseResponse } from './fake-sse.js';

const URL_ = 'https://router.hostinger.com/v1/chat/completions';
const DONE = 'data: [DONE]';
const okLines = [chunk({ content: 'x' }, 'stop'), DONE];
let fetchMock: ReturnType<typeof vi.fn>;

const stubFetch = (lines: string[] = okLines, opts?: { status?: number; splitAt?: number[] }) => {
  fetchMock = vi.fn(async () => sseResponse(lines, opts));
  vi.stubGlobal('fetch', fetchMock);
};
const make = (reasoningEffort = 'none') => createHostingerChat({ apiKey: 'k', model: 'm1', reasoningEffort });
const req = (o: Partial<ChatRequest> = {}): ChatRequest => ({ system: 'SYS', contents: [], tools: [], ...o });
const collect = async (r: ChatRequest = req(), m = make()) => {
  const out: ChatEvent[] = [];
  for await (const e of m.streamChat(r)) out.push(e);
  return out;
};
const body = () => JSON.parse(fetchMock.mock.calls[0]![1].body as string);
const user = (text: string): Content => ({ role: 'user', parts: [{ text }] });
const tool = (name = 'search'): FunctionDeclaration => ({ name, description: 'd', parametersJsonSchema: { type: 'object', properties: {} } });
const tc = (o: object) => chunk({ tool_calls: [o] });

beforeEach(() => stubFetch());
afterEach(() => vi.unstubAllGlobals());

describe('createHostingerChat request', () => {
  it('posts to the router with bearer key, model, stream and reasoning effort', async () => {
    await collect();
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(URL_);
    expect(init.method).toBe('POST');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer k', 'Content-Type': 'application/json' });
    const b = body();
    expect(b).toMatchObject({ model: 'm1', stream: true, reasoning_effort: 'none' });
    expect(b).not.toHaveProperty('temperature');
    expect(b).not.toHaveProperty('max_tokens');
  });

  it('passes the abort signal to fetch', async () => {
    const ac = new AbortController();
    await collect(req({ signal: ac.signal }));
    expect(fetchMock.mock.calls[0]![1].signal).toBe(ac.signal);
  });

  it('sends system first, then history as OpenAI messages', async () => {
    await collect(req({ contents: [user('hi'), { role: 'model', parts: [{ text: 'yo' }] }, user('q')] }));
    expect(body().messages).toEqual([
      { role: 'system', content: 'SYS' },
      { role: 'user', content: 'hi' },
      { role: 'assistant', content: 'yo' },
      { role: 'user', content: 'q' },
    ]);
  });

  it('maps a model tool call turn and its responses', async () => {
    await collect(req({
      contents: [
        user('q'),
        { role: 'model', parts: [{ text: 'Let me check.' }, { functionCall: { id: 'c1', name: 'search', args: { query: 'x' } } }] },
        { role: 'user', parts: [{ functionResponse: { id: 'c1', name: 'search', response: { results: [1] } } }] },
      ],
    }));
    const m = body().messages;
    expect(m[2]).toEqual({
      role: 'assistant',
      content: 'Let me check.',
      tool_calls: [{ id: 'c1', type: 'function', function: { name: 'search', arguments: '{"query":"x"}' } }],
    });
    expect(m[3]).toEqual({ role: 'tool', tool_call_id: 'c1', content: '{"results":[1]}' });
  });

  it('model turn with only tool calls has null content', async () => {
    await collect(req({ contents: [user('q'), { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'search', args: {} } }] }] }));
    expect(body().messages[2].content).toBeNull();
  });

  it('raw-string args are sent back unchanged', async () => {
    await collect(req({ contents: [user('q'), { role: 'model', parts: [{ functionCall: { id: 'c1', name: 'search', args: '{bad' as never } }] }] }));
    expect(body().messages[2].tool_calls[0].function.arguments).toBe('{bad');
  });

  it('maps tool declarations to OpenAI tools', async () => {
    await collect(req({ tools: [tool()] }));
    const b = body();
    expect(b.tools).toEqual([{ type: 'function', function: { name: 'search', description: 'd', parameters: { type: 'object', properties: {} } } }]);
    expect(b).not.toHaveProperty('tool_choice');
  });

  it('omits tools when none are given', async () => {
    await collect(req({ tools: [] }));
    expect(body()).not.toHaveProperty('tools');
  });

  it('forceText sends tool_choice none and keeps tools', async () => {
    await collect(req({ tools: [tool()], forceText: true }));
    expect(body().tool_choice).toBe('none');
    expect(body().tools).toHaveLength(1);
  });

  it('no request is made until iteration', () => {
    make().streamChat(req());
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('createHostingerChat stream', () => {
  it('yields text deltas in order', async () => {
    stubFetch([chunk({ role: 'assistant', content: '' }), chunk({ content: 'Hi ' }), chunk({ content: 'there' }), chunk({}, 'stop'), DONE]);
    expect(await collect()).toEqual([
      { type: 'text', text: 'Hi ' },
      { type: 'text', text: 'there' },
      { type: 'done', content: { role: 'model', parts: [{ text: 'Hi there' }] }, finishReason: 'stop' },
    ]);
  });

  it('accumulates tool call fragments across chunks', async () => {
    stubFetch([
      tc({ index: 0, id: 'c1', type: 'function', function: { name: 'search', arguments: '' } }),
      tc({ index: 0, function: { arguments: '{"que' } }),
      tc({ index: 0, function: { arguments: 'ry":"x"}' } }),
      tc({ index: 1, id: 'c2', function: { name: 'saved_homes', arguments: '' } }),
      chunk({}, 'tool_calls'),
      DONE,
    ]);
    expect(await collect()).toEqual([
      {
        type: 'done',
        content: {
          role: 'model',
          parts: [
            { functionCall: { id: 'c1', name: 'search', args: { query: 'x' } } },
            { functionCall: { id: 'c2', name: 'saved_homes', args: {} } },
          ],
        },
        finishReason: 'tool_calls',
      },
    ]);
  });

  it('unparseable tool arguments become the raw string', async () => {
    stubFetch([tc({ index: 0, id: 'c1', function: { name: 'search', arguments: '{"query":' } }), DONE]);
    const done = (await collect()).at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.content.parts![0]!.functionCall!.args).toBe('{"query":');
  });

  it('missing tool call id gets call_<index>', async () => {
    stubFetch([tc({ index: 0, function: { name: 'search', arguments: '{}' } }), DONE]);
    const done = (await collect()).at(-1) as Extract<ChatEvent, { type: 'done' }>;
    expect(done.content.parts![0]!.functionCall!.id).toBe('call_0');
  });

  it('tolerates blank lines, comments, unknown fields and a usage-only chunk', async () => {
    const withFoo = chunk({ content: 'a' }).replace(/\}$/, ',"foo":1}');
    stubFetch(['', ': ping', withFoo, 'data: {"choices":[],"usage":{"total_tokens":5}}', DONE]);
    expect(await collect()).toEqual([
      { type: 'text', text: 'a' },
      { type: 'done', content: { role: 'model', parts: [{ text: 'a' }] } },
    ]);
  });

  it('handles a JSON line split across reads', async () => {
    const line = chunk({ content: 'hello' });
    stubFetch([line, DONE], { splitAt: [Math.floor(line.length / 2)] });
    const ev = await collect();
    expect(ev.filter((e) => e.type === 'text')).toEqual([{ type: 'text', text: 'hello' }]);
  });

  it('ends cleanly without [DONE] or finish_reason', async () => {
    stubFetch([chunk({ content: 'x' })]);
    const ev = await collect();
    expect(ev).toEqual([
      { type: 'text', text: 'x' },
      { type: 'done', content: { role: 'model', parts: [{ text: 'x' }] } },
    ]);
    expect(ev[1]).not.toHaveProperty('finishReason');
  });
});

describe('createHostingerChat errors', () => {
  it('non-2xx throws with status and a credits hint', async () => {
    stubFetch(['{"error":{"message":"insufficient"}}'], { status: 402 });
    const err = await collect().then(() => null, (e: Error & { status?: number }) => e);
    expect(err).not.toBeNull();
    expect(err!.status).toBe(402);
    expect(err!.message).toContain('HTTP 402');
    expect(err!.message).toContain('insufficient');
    expect(err!.message).toContain('heck AI Router credits');
    expect(err!.message).not.toContain('Bearer');
    expect(err!.message).not.toMatch(/\bk\b(?!ey)/);
  });

  it.each([503, 429])('%i keeps its status for the service retry', async (status) => {
    stubFetch(['{}'], { status });
    await expect(collect()).rejects.toMatchObject({ status });
  });

  it('stream error chunk throws without status', async () => {
    stubFetch(['data: {"error":{"message":"boom"}}']);
    const err = await collect().then(() => null, (e: Error & { status?: number }) => e);
    expect(err!.message).toContain('boom');
    expect(err!.status).toBeUndefined();
  });

  it('unknown reasoning effort throws at creation', () => {
    expect(() => make('extreme')).toThrow();
    for (const v of ['none', 'medium', 'max']) expect(() => make(v)).not.toThrow();
  });
});
