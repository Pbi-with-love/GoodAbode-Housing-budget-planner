const embedContent = vi.fn();
vi.mock('@google/genai', () => ({
  GoogleGenAI: class {
    models = { embedContent };
  },
}));

import { createGoogleGemini } from '../../../src/modules/assistant/gemini.google.js';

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

  it('streamChat is not implemented yet', async () => {
    const run = async () => {
      for await (const _ of make().streamChat({ system: '', turns: [], tools: [] })) void _;
    };
    await expect(run()).rejects.toThrow(/slice 03/);
  });
});
