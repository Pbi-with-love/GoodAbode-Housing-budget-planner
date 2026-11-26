import { openSse } from '../../../src/modules/assistant/chat/sse.js';

function fakeRes() {
  const log: string[] = [];
  const headers: Record<string, unknown> = {};
  const res: any = {
    setHeader: vi.fn((k: string, v: unknown) => {
      headers[k.toLowerCase()] = v;
      log.push(`header:${k.toLowerCase()}`);
    }),
    writeHead: vi.fn((_status: number, h: Record<string, unknown> = {}) => {
      for (const [k, v] of Object.entries(h)) headers[k.toLowerCase()] = v;
      log.push('writeHead');
    }),
    flushHeaders: vi.fn(() => log.push('flush')),
    write: vi.fn((chunk: string) => {
      log.push(`write:${chunk}`);
      return true;
    }),
  };
  return { res, log, headers };
}

describe('openSse', () => {
  afterEach(() => vi.useRealTimers());

  it('writes event frames', () => {
    const { res, log, headers } = fakeRes();
    const sse = openSse(res);
    sse.send('delta', { text: 'a' });
    sse.close();
    expect(res.write).toHaveBeenCalledWith('event: delta\ndata: {"text":"a"}\n\n');
    expect(headers['content-type']).toBe('text/event-stream');
    expect(headers['cache-control']).toBe('no-cache');
    expect(headers['connection']).toBe('keep-alive');
    expect(headers['x-accel-buffering']).toBe('no');
    expect(res.flushHeaders).toHaveBeenCalled();
    const firstWrite = log.findIndex((l) => l.startsWith('write:'));
    expect(log.indexOf('flush')).toBeLessThan(firstWrite);
    expect(log.findLastIndex((l) => l.startsWith('header:') || l === 'writeHead')).toBeLessThan(firstWrite);
  });

  it('pings every 15 s until closed', () => {
    vi.useFakeTimers();
    const { res } = fakeRes();
    const sse = openSse(res);
    vi.advanceTimersByTime(14_999);
    expect(res.write).not.toHaveBeenCalledWith(': ping\n\n');
    vi.advanceTimersByTime(1);
    expect(res.write).toHaveBeenCalledWith(': ping\n\n');
    sse.close();
    res.write.mockClear();
    vi.advanceTimersByTime(60_000);
    expect(res.write).not.toHaveBeenCalled();
  });
});
