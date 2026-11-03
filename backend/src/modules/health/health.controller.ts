import type { Request, Response } from 'express';
import type postgres from 'postgres';

const HEALTH_TIMEOUT_MS = 3000;

function withTimeout<T>(promise: PromiseLike<T>, timeoutMs: number): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Health check timed out.')), timeoutMs);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (error: unknown) => {
        clearTimeout(timer);
        reject(error);
      },
    );
  });
}

export class HealthController {
  constructor(private readonly sql: postgres.Sql) {}

  /**
   * Liveness plus database readiness. A running process with an unreachable
   * database reports 503 so a deployment is not considered healthy.
   */
  check = async (_req: Request, res: Response): Promise<void> => {
    try {
      await withTimeout(this.sql`SELECT 1`, HEALTH_TIMEOUT_MS);
      res.status(200).json({ status: 'ok', database: 'ok' });
    } catch (error) {
      console.error('Health check failed:', error);
      res.status(503).json({ status: 'degraded', database: 'unavailable' });
    }
  };
}
