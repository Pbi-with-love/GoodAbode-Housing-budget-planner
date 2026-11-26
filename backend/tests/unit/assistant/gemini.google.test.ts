const embedContent = vi.fn();
const generateContentStream = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { embedContent, generateContentStream };
  },
}));

import { createGoogleGemini } from '../../../src/modules/assistant/llm/gemini.google.js';

const vec = (n: number, v = 1) => ({ values: Array<number>(n).fill(v) });
const make = (batchSize = 20) => createGoogleGemini({ apiKey: 'k', embedModel: 'm', batchSize });

beforeEach(() => {
  embedContent.mockReset();
  embedContent.mockImplementation(async ({ contents }: { contents: string[] }) => ({
    embeddings: contents.map(() => vec(1536)),
  }));
});

describe('createGoogleGemini', () => {
  it('sends model, taskType and outputDimensionality', async () => {
    await make().embed(['a'], 'RETRIEVAL_DOCUMENT');
    expect(embedContent).toHaveBeenCalledWith({
      model: 'm',
      contents: ['a'],
      config: { taskType: 'RETRIEVAL_DOCUMENT', outputDimensionality: 1536 },
    });
  });

  it('splits input into batches of batchSize', async () => {
    const out = await make(2).embed(['a', 'b', 'c', 'd', 'e'], 'RETRIEVAL_DOCUMENT');
    expect(embedContent.mock.calls.map((c) => c[0].contents.length)).toEqual([2, 2, 1]);
    expect(out).toHaveLength(5);
  });

  it('returns normalized vectors', async () => {
    embedContent.mockResolvedValue({ embeddings: [vec(1536, 2)] });
    const [v] = await make().embed(['a'], 'RETRIEVAL_QUERY');
    for (const x of v!) expect(x).toBeCloseTo(1 / Math.sqrt(1536));
  });

  it('rejects a wrong dimension', async () => {
    embedContent.mockResolvedValue({ embeddings: [vec(768)] });
    await expect(make().embed(['a'], 'RETRIEVAL_DOCUMENT')).rejects.toThrow(/1536/);
  });

  it('rejects a count mismatch', async () => {
    embedContent.mockResolvedValue({ embeddings: [vec(1536)] });
    await expect(make().embed(['a', 'b'], 'RETRIEVAL_DOCUMENT')).rejects.toThrow();
  });

  describe('streamChat', () => {
    const chunk = (...parts: object[]) => ({ candidates: [{ content: { parts } }] });
    const script = (...chunks: object[]) =>
      generateContentStream.mockImplementation(async () =>
        (async function* () {
          yield* chunks;
        })(),
      );
    const chat = (opts: Partial<Parameters<typeof createGoogleGemini>[0]> = {}) =>
      createGoogleGemini({ apiKey: 'k', embedModel: 'm', batchSize: 20, chatModel: 'c1', chatThinking: 'medium', ...opts });
    const collect = async (it: AsyncIterable<any>) => {
      const out: any[] = [];
      for await (const e of it) out.push(e);
      return out;
    };
    const tool = { name: 'search', description: 'd', parametersJsonSchema: { type: 'object' } };

    beforeEach(() => {
      generateContentStream.mockReset();
      script();
    });

    it('sends model, system, tools, thinking and signal', async () => {
      const signal = new AbortController().signal;
      await collect(chat().streamChat({ system: 'sys', contents: [], tools: [tool], signal }));
      const arg = generateContentStream.mock.calls[0]![0];
      expect(arg.model).toBe('c1');
      expect(arg.config.systemInstruction).toBe('sys');
      expect(arg.config.tools[0].functionDeclarations).toEqual([tool]);
      expect(arg.config.thinkingConfig.thinkingLevel).toBe('MEDIUM');
      expect(arg.config.abortSignal).toBe(signal);
    });

    it('forceText keeps tools and sets function calling mode NONE', async () => {
      await collect(chat().streamChat({ system: 's', contents: [], tools: [tool], forceText: true }));
      const config = generateContentStream.mock.calls[0]![0].config;
      expect(config.tools[0].functionDeclarations).toEqual([tool]);
      expect(config.toolConfig.functionCallingConfig.mode).toBe('NONE');
    });

    it('has no toolConfig without forceText', async () => {
      await collect(chat().streamChat({ system: 's', contents: [], tools: [tool] }));
      expect(generateContentStream.mock.calls[0]![0].config.toolConfig).toBeUndefined();
    });

    it('omits tools when none are given', async () => {
      await collect(chat().streamChat({ system: 's', contents: [], tools: [] }));
      expect(generateContentStream.mock.calls[0]![0].config.tools).toBeUndefined();
    });

    it('yields text deltas without thoughts', async () => {
      script(chunk({ thought: true, text: 'hmm' }), chunk({ text: 'Hi ' }), chunk({ text: 'there' }));
      const events = await collect(chat().streamChat({ system: 's', contents: [], tools: [] }));
      expect(events.filter((e) => e.type === 'text').map((e) => e.text)).toEqual(['Hi ', 'there']);
    });

    it('ends with the full model turn', async () => {
      const a = { text: 'a', thoughtSignature: 's1' };
      const b = { functionCall: { name: 'search', args: { query: 'x' } } };
      script(chunk(a), chunk(b));
      const events = await collect(chat().streamChat({ system: 's', contents: [], tools: [] }));
      expect(events.at(-1)).toEqual({ type: 'done', content: { role: 'model', parts: [a, b] } });
    });

    it('yields no text for thought-only chunks and still ends with done', async () => {
      const thought = { thought: true, text: 'hmm' };
      script(chunk(thought));
      const events = await collect(chat().streamChat({ system: 's', contents: [], tools: [] }));
      expect(events.some((e) => e.type === 'text')).toBe(false);
      expect(events.at(-1)).toMatchObject({ type: 'done', content: { role: 'model', parts: [thought] } });
    });

    it('passes finishReason through on done', async () => {
      script({ candidates: [{ content: { parts: [{ thought: true, text: 'x' }] }, finishReason: 'MAX_TOKENS' }] });
      const events = await collect(chat().streamChat({ system: 's', contents: [], tools: [] }));
      expect(events.at(-1)).toEqual({ type: 'done', content: { role: 'model', parts: [{ thought: true, text: 'x' }] }, finishReason: 'MAX_TOKENS' });
    });

    it('without chatModel throws', async () => {
      const g = chat({ chatModel: undefined });
      await expect(async () => collect(g.streamChat({ system: 's', contents: [], tools: [] }))).rejects.toThrow(/chat model/i);
      expect(generateContentStream).not.toHaveBeenCalled();
    });
  });

  it('unknown thinking level throws at creation', () => {
    expect(() => createGoogleGemini({ apiKey: 'k', embedModel: 'm', batchSize: 20, chatModel: 'c', chatThinking: 'extreme' })).toThrow();
    expect(() => createGoogleGemini({ apiKey: 'k', embedModel: 'm', batchSize: 20, chatModel: 'c', chatThinking: 'HIGH' })).not.toThrow();
  });
});
