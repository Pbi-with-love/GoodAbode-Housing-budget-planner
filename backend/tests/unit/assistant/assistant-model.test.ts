const embedContent = vi.fn();
const generateContentStream = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { embedContent, generateContentStream };
  },
}));

vi.mock('../../../src/infrastructure/redis.js', () => ({ redisClient: { get: vi.fn(), set: vi.fn() } }));
vi.mock('../../../src/config.js', () => ({ config: { embedBatchSize: 20 } }));

import { createAssistantModel } from '../../../src/modules/assistant/index.js';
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
  generateContentStream.mockReset();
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

describe('createAssistantModel', () => {
  it.each(['geminiApiKey', 'geminiEmbedModel', 'hostingerApiKey', 'hostingerChatModel'] as const)(
    'returns null when %s is missing',
    (key) => {
      expect(createAssistantModel({ ...full, [key]: undefined })).toBeNull();
    },
  );

  it('embeds with Gemini', async () => {
    const m = createAssistantModel(full)!;
    expect(m.embedModel).toBe('ge');
    await m.embed(['a'], 'RETRIEVAL_QUERY');
    expect(embedContent).toHaveBeenCalledWith(expect.objectContaining({ model: 'ge' }));
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('chats through the Hostinger router', async () => {
    const m = createAssistantModel(full)!;
    for await (const _ of m.streamChat({ system: 's', contents: [], tools: [] })) void _;
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/chat\/completions$/);
    expect(JSON.parse(init.body as string).model).toBe('gpt-6-luna');
    expect(generateContentStream).not.toHaveBeenCalled();
  });

  it('invalid reasoning effort disables chat without throwing', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    let m: unknown;
    expect(() => (m = createAssistantModel({ ...full, chatReasoningEffort: 'extreme' }))).not.toThrow();
    expect(m).toBeNull();
    expect(err).toHaveBeenCalledTimes(1);
    expect(String(err.mock.calls[0]![0])).toContain('CHAT_REASONING_EFFORT');
  });
});
