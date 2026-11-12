import { startSessionCleanup } from '../../../src/modules/auth/session-cleanup.js';

const DAY = 24 * 60 * 60 * 1000;

describe('startSessionCleanup', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('runs once at startup and then every 24 hours', async () => {
    const service = { cleanupExpiredSessions: vi.fn().mockResolvedValue(0) };

    const timer = startSessionCleanup(service);
    expect(service.cleanupExpiredSessions).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(DAY - 1);
    expect(service.cleanupExpiredSessions).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(1);
    expect(service.cleanupExpiredSessions).toHaveBeenCalledTimes(2);
    clearInterval(timer);
  });

  it('logs a failed run and keeps the schedule', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const service = {
      cleanupExpiredSessions: vi
        .fn()
        .mockRejectedValueOnce(new Error('db down'))
        .mockResolvedValue(0),
    };

    const timer = startSessionCleanup(service);
    await vi.advanceTimersByTimeAsync(0);
    expect(error).toHaveBeenCalledWith('Session cleanup failed:', expect.any(Error));

    await vi.advanceTimersByTimeAsync(DAY);
    expect(service.cleanupExpiredSessions).toHaveBeenCalledTimes(2);
    clearInterval(timer);
  });

  it('does not keep the process alive', () => {
    const service = { cleanupExpiredSessions: vi.fn().mockResolvedValue(0) };

    const timer = startSessionCleanup(service);

    expect(timer.hasRef()).toBe(false);
    clearInterval(timer);
  });
});
