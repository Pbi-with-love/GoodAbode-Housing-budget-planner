const embedContent = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { embedContent };
  },
}));

vi.mock('../../../src/infrastructure/redis.js', () => ({ redisClient: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../../src/config.js', () => ({ config: { embedBatchSize: 20 } }));

import { createAssistantModels } from '../../../src/modules/assistant/index.js';
import { chunk, sseResponse } from './fake-sse.js';

const full = {
  geminiApiKey: 'gk',
  geminiEmbedModel: 'ge',
  embedBatchSize: 20,
  hostingerApiKey: 'hk',
  hostingerChatModel: 'gpt-6-luna',
  chatReasoningEffort: 'none',
};
let fetchMock: ReturnType<typeof vi.fn>;

beforeEach(() => {
  embedContent.mockReset();
  embedContent.mockImplementation(async ({ contents }: { contents: string[] }) => ({
    embeddings: contents.map(() => ({ values: Array<number>(1536).fill(1) })),
  }));
  fetchMock = vi.fn(async () => sseResponse([chunk({ content: 'x' }, 'stop'), 'data: [DONE]']));
  vi.stubGlobal('fetch', fetchMock);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('createAssistantModels', () => {
  it.each(['geminiApiKey', 'geminiEmbedModel'] as const)('returns no embedder and no chat when %s is missing', (key) => {
    expect(createAssistantModels({ ...full, [key]: undefined })).toEqual({ embedder: null, chat: null });
  });

  it.each(['hostingerApiKey', 'hostingerChatModel'] as const)('returns no chat but a working embedder when %s is missing', (key) => {
    const m = createAssistantModels({ ...full, [key]: undefined });
    expect(m.chat).toBeNull();
    expect(m.embedder!.embedModel).toBe('ge');
  });

  it('embeds with Gemini', async () => {
    const { embedder } = createAssistantModels(full);
    await embedder!.embed(['a'], 'RETRIEVAL_QUERY');
    expect(embedContent).toHaveBeenCalledWith(expect.objectContaining({ model: 'ge' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('chats through the Hostinger router', async () => {
    const { chat } = createAssistantModels(full);
    for await (const _ of chat!.streamChat({ messages: [{ role: 'user', content: 'hi' }], tools: [] })) void _;
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/chat\/completions$/);
    const b = JSON.parse(init.body as string);
    expect(b.model).toBe('gpt-6-luna');
    expect(b.messages).toEqual([{ role: 'user', content: 'hi' }]);
    expect(embedContent).not.toHaveBeenCalled();
  });

  it('invalid reasoning effort disables chat without throwing', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let m: ReturnType<typeof createAssistantModels> | undefined;
    expect(() => (m = createAssistantModels({ ...full, chatReasoningEffort: 'extreme' }))).not.toThrow();
    expect(m!.chat).toBeNull();
    expect(m!.embedder).not.toBeNull();
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0]![0])).toContain('CHAT_REASONING_EFFORT');
  });
});
