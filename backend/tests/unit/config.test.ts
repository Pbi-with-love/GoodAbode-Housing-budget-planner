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
});
