import { basename, isAbsolute } from 'node:path';

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetModules();
});

describe('config', () => {
  it('defaults the media settings', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('MEDIA_ROOT', undefined);
    vi.stubEnv('MEDIA_BASE_URL', undefined);
    const { config } = await import('../../src/config.js');

    expect(isAbsolute(config.mediaRoot)).toBe(true);
    expect(basename(config.mediaRoot)).toBe('media');
    expect(config.mediaBaseUrl).toBe('/media');
  });

  it('reads MEDIA_ROOT and MEDIA_BASE_URL', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('MEDIA_ROOT', '/tmp/m');
    vi.stubEnv('MEDIA_BASE_URL', 'https://x.test/media');
    const { config } = await import('../../src/config.js');

    expect(config.mediaRoot).toBe('/tmp/m');
    expect(config.mediaBaseUrl).toBe('https://x.test/media');
  });

  it('leaves Gemini settings undefined when unset', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    for (const n of ['GEMINI_API_KEY', 'GEMINI_EMBED_MODEL', 'GEMINI_CHAT_MODEL', 'EMBED_BATCH_SIZE']) vi.stubEnv(n, undefined);
    const { config } = await import('../../src/config.js');

    expect(config.geminiApiKey).toBeUndefined();
    expect(config.geminiEmbedModel).toBeUndefined();
    expect(config.geminiChatModel).toBeUndefined();
    expect(config.embedBatchSize).toBe(20);
  });

  it('treats an empty GEMINI_API_KEY as unset', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('GEMINI_API_KEY', '');
    const { config } = await import('../../src/config.js');

    expect(config.geminiApiKey).toBeUndefined();
  });

  it('reads the Gemini settings', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('GEMINI_API_KEY', 'k');
    vi.stubEnv('GEMINI_EMBED_MODEL', 'm-embed');
    vi.stubEnv('GEMINI_CHAT_MODEL', 'm-chat');
    vi.stubEnv('EMBED_BATCH_SIZE', '7');
    const { config } = await import('../../src/config.js');

    expect(config.geminiApiKey).toBe('k');
    expect(config.geminiEmbedModel).toBe('m-embed');
    expect(config.geminiChatModel).toBe('m-chat');
    expect(config.embedBatchSize).toBe(7);
  });

  it('does not require a Gemini key', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('GEMINI_API_KEY', undefined);
    await expect(import('../../src/config.js')).resolves.toBeDefined();
  });
});
