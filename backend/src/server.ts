import 'dotenv/config';
import { config } from './config.js';
import { app } from './app.js';
import { sql } from './infrastructure/database.js';
import { connectRedis } from './infrastructure/redis.js';

async function main(): Promise<void> {
  // Verify database connection
  await sql`SELECT 1`;
  console.log('PostgreSQL connected');

  // Connect to Redis
  await connectRedis();

  app.listen(config.port, config.host, () => {
    console.log(`Server listening on http://${config.host}:${config.port}`);
  });
}

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
