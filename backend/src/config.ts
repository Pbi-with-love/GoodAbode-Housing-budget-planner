import { join } from 'node:path';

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

function optionalValue(name: string): string | undefined {
  return process.env[name] || undefined;
}

export const config = {
  databaseUrl: requireEnv('DATABASE_URL'),
  databaseMaxConnections: parseInt(optionalEnv('DATABASE_MAX_CONNECTIONS', '5'), 10),
  redisUrl: optionalEnv('REDIS_URL', 'redis://localhost:6379'),
  port: parseInt(optionalEnv('PORT', '3000'), 10),
  host: optionalEnv('HOST', '127.0.0.1'),
  // Bundled demo photos live here; uploads are written to the same folder.
  // Resolved from this file so it works from src (tsx) and dist alike.
  mediaRoot: optionalEnv('MEDIA_ROOT', join(import.meta.dirname, '..', 'media')),
  mediaBaseUrl: optionalEnv('MEDIA_BASE_URL', '/media'),
  geminiApiKey: optionalValue('GEMINI_API_KEY'),
  geminiEmbedModel: optionalValue('GEMINI_EMBED_MODEL'),
  geminiChatModel: optionalValue('GEMINI_CHAT_MODEL'),
  geminiChatThinking: optionalEnv('GEMINI_CHAT_THINKING', 'medium'),
  embedBatchSize: parseInt(optionalEnv('EMBED_BATCH_SIZE', '20'), 10),
  hostingerApiKey: optionalValue('HOSTINGER_API_KEY'),
  hostingerChatModel: optionalValue('HOSTINGER_CHAT_MODEL'),
  chatReasoningEffort: optionalEnv('CHAT_REASONING_EFFORT', 'none'),
} as const;
