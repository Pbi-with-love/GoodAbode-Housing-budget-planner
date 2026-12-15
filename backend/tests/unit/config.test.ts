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

  it('keeps S3 off unless a bucket is set', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    for (const n of ['AWS_S3_BUCKET', 'AWS_REGION', 'S3_PUBLIC_BASE_URL']) vi.stubEnv(n, undefined);
    const { config } = await import('../../src/config.js');

    expect(config.s3).toBeUndefined();
  });

  it('reads the S3 settings when a bucket is set', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('AWS_S3_BUCKET', 'b');
    vi.stubEnv('AWS_REGION', 'eu-north-1');
    vi.stubEnv('S3_PUBLIC_BASE_URL', 'https://b.s3.eu-north-1.amazonaws.com');
    const { config } = await import('../../src/config.js');

    expect(config.s3).toEqual({ bucket: 'b', region: 'eu-north-1', publicBaseUrl: 'https://b.s3.eu-north-1.amazonaws.com' });
  });

  it('refuses to start with a bucket but no region or public URL', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('AWS_S3_BUCKET', 'b');
    vi.stubEnv('AWS_REGION', undefined);
    vi.stubEnv('S3_PUBLIC_BASE_URL', undefined);

    await expect(import('../../src/config.js')).rejects.toThrow('AWS_REGION');
  });

  it('leaves Gemini settings undefined when unset', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    for (const n of ['GEMINI_API_KEY', 'GEMINI_EMBED_MODEL', 'EMBED_BATCH_SIZE']) vi.stubEnv(n, undefined);
    const { config } = await import('../../src/config.js');

    expect(config.geminiApiKey).toBeUndefined();
    expect(config.geminiEmbedModel).toBeUndefined();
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
    vi.stubEnv('EMBED_BATCH_SIZE', '7');
    const { config } = await import('../../src/config.js');

    expect(config.geminiApiKey).toBe('k');
    expect(config.geminiEmbedModel).toBe('m-embed');
    expect(config).not.toHaveProperty('geminiChatModel');
    expect(config).not.toHaveProperty('geminiChatThinking');
    expect(config.embedBatchSize).toBe(7);
  });

  it('does not require a Gemini key', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('GEMINI_API_KEY', undefined);
    await expect(import('../../src/config.js')).resolves.toBeDefined();
  });

  it('keeps the embedding queue off unless EMBED_QUEUE_URL is set', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('EMBED_QUEUE_URL', undefined);
    const { config } = await import('../../src/config.js');

    expect((config as any).embedQueue).toBeUndefined();
  });

  it('reads the embedding queue settings', async () => {
    const url = 'https://sqs.eu-north-1.amazonaws.com/123456789012/sp-hephaestus-embed-queue';
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('EMBED_QUEUE_URL', url);
    vi.stubEnv('AWS_REGION', 'eu-north-1');
    const { config } = await import('../../src/config.js');

    expect((config as any).embedQueue).toEqual({ url, region: 'eu-north-1' });
  });

  it('fails fast when EMBED_QUEUE_URL is set without AWS_REGION', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('EMBED_QUEUE_URL', 'x');
    vi.stubEnv('AWS_REGION', undefined);

    await expect(import('../../src/config.js')).rejects.toThrow(/AWS_REGION/);
  });

  it('ignores the old EMBED_LAMBDA_NAME', async () => {
    vi.stubEnv('DATABASE_URL', 'postgres://x');
    vi.stubEnv('EMBED_LAMBDA_NAME', 'sp-hephaestus-embed');
    vi.stubEnv('AWS_REGION', 'eu-north-1');
    vi.stubEnv('EMBED_QUEUE_URL', undefined);
    const { config } = await import('../../src/config.js');

    expect((config as any).embedQueue).toBeUndefined();
    expect(config).not.toHaveProperty('embedLambda');
  });
});
