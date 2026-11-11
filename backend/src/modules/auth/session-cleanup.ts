import type { AuthService } from './auth.service.js';

const DAY = 24 * 60 * 60 * 1000;

export function startSessionCleanup(
  authService: Pick<AuthService, 'cleanupExpiredSessions'>,
): NodeJS.Timeout {
  const run = () => {
    authService.cleanupExpiredSessions().catch((err: unknown) => {
      console.error('Session cleanup failed:', err);
    });
  };
  run();
  // unref so the timer never keeps the process (or a test run) alive
  return setInterval(run, DAY).unref();
}
