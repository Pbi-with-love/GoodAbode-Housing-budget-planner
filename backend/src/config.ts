function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function optionalEnv(name: string, defaultValue: string): string {
  return process.env[name] ?? defaultValue;
}

export const config = {
  databaseUrl: requireEnv('DATABASE_URL'),
  databaseMaxConnections: parseInt(optionalEnv('DATABASE_MAX_CONNECTIONS', '5'), 10),
  redisUrl: optionalEnv('REDIS_URL', 'redis://localhost:6379'),
  port: parseInt(optionalEnv('PORT', '3000'), 10),
  host: optionalEnv('HOST', '127.0.0.1'),
  mediaRoot: optionalEnv('MEDIA_ROOT', '/srv/media'),
  mediaBaseUrl: optionalEnv('MEDIA_BASE_URL', '/media'),
} as const;
