import { createClient } from 'redis';
import { config } from '../config.js';

export const redisClient = createClient({
  url: config.redisUrl,
  socket: {
    // A cache outage must not block startup: fail fast instead of retrying
    // forever, so server.ts can catch and continue without Redis.
    connectTimeout: 3000,
    reconnectStrategy: false,
  },
});

redisClient.on('error', (err) => {
  console.error('Redis client error:', err);
});

export async function connectRedis(): Promise<void> {
  await redisClient.connect();
  console.log('Redis connected');
}
