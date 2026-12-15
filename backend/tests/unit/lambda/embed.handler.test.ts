const counts = { embedded: 1, unchanged: 5, deleted: 0 };
const end = vi.fn().mockResolvedValue(undefined);
const run = vi.fn();
const postgres = vi.fn(() => ({ end }));
const buildEmbeddingService = vi.fn(() => ({ run }));

vi.mock('postgres', () => ({ default: postgres }));
vi.mock('../../../src/modules/assistant/embedding/embedding.factory.js', () => ({ buildEmbeddingService }));

beforeEach(() => {
  vi.clearAllMocks();
  vi.resetModules();
  vi.stubEnv('DATABASE_URL', 'postgres://x');
  vi.stubEnv('GEMINI_API_KEY', 'k');
  vi.stubEnv('GEMINI_EMBED_MODEL', 'm');
  vi.spyOn(console, 'log').mockImplementation(() => {});
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.restoreAllMocks();
});

const load = async () => (await import('../../../src/lambda/embed.js')).handler;

describe('Lambda embed handler', () => {
  it('runs the embedding once and returns the counts', async () => {
    run.mockResolvedValue(counts);
    expect(await (await load())()).toEqual(counts);
    expect(run).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
    expect(console.log).toHaveBeenCalledWith('Embedding run', counts);
  });

  it('passes the knowledge folder next to the handler', async () => {
    run.mockResolvedValue(counts);
    await (await load())();
    const calls = buildEmbeddingService.mock.calls as unknown as unknown[][];
    expect(String(calls[0]![2])).toMatch(/\/lambda\/knowledge$/);
  });

  it('closes the connection when the run fails', async () => {
    run.mockRejectedValue(new Error('quota'));
    await expect((await load())()).rejects.toThrow('quota');
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('refuses to run without Gemini settings', async () => {
    vi.stubEnv('GEMINI_API_KEY', undefined);
    await expect((await load())()).rejects.toThrow(/GEMINI_API_KEY/);
    expect(postgres).not.toHaveBeenCalled();
    expect(buildEmbeddingService).not.toHaveBeenCalled();
  });

  it('ignores the SQS batch and runs once', async () => {
    run.mockResolvedValue(counts);
    const event = { Records: [{ body: '{"reason":"listing-changed"}' }, { body: 'not json' }, { body: '' }] };
    expect(await (await load())(event)).toEqual(counts);
    expect(run).toHaveBeenCalledTimes(1);
    expect(end).toHaveBeenCalledTimes(1);
  });

  it('fails the whole batch when the run fails', async () => {
    run.mockRejectedValue(new Error('quota'));
    await expect((await load())({ Records: [{ body: 'a' }, { body: 'b' }] })).rejects.toThrow('quota');
    expect(end).toHaveBeenCalledTimes(1);
  });
});
