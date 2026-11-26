import { startEmbeddingJob } from '../../../src/modules/assistant/embedding/embed-job.js';

const DAY = 24 * 60 * 60 * 1000;

describe('startEmbeddingJob', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs at startup and every 24 hours', async () => {
    const service = { run: vi.fn().mockResolvedValue({ embedded: 0, unchanged: 0, deleted: 0 }) };
    const timer = startEmbeddingJob(service);
    expect(service.run).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(DAY);
    expect(service.run).toHaveBeenCalledTimes(2);
    clearInterval(timer);
  });

  it('logs a failed run and keeps the schedule', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const service = {
      run: vi.fn().mockRejectedValueOnce(new Error('quota')).mockResolvedValue({ embedded: 0, unchanged: 0, deleted: 0 }),
    };
    const timer = startEmbeddingJob(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(error).toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(DAY);
    expect(service.run).toHaveBeenCalledTimes(2);
    clearInterval(timer);
  });

  it('is skipped without a service', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => {});
    expect(startEmbeddingJob(null)).toBeUndefined();
    expect(log).toHaveBeenCalledTimes(1);
    expect(String(log.mock.calls[0]![0])).toContain('GEMINI_API_KEY');
    expect(vi.getTimerCount()).toBe(0);
  });
});
