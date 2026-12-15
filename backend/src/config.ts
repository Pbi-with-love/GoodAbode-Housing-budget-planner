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

/** S3 image storage is on only when AWS_S3_BUCKET is set; then its region and public URL are required. */
function s3Settings() {
  const bucket = optionalValue('AWS_S3_BUCKET');
  if (!bucket) return undefined;
  return { bucket, region: requireEnv('AWS_REGION'), publicBaseUrl: requireEnv('S3_PUBLIC_BASE_URL') };
}

/** The embedding Lambda is on only when EMBED_LAMBDA_NAME is set; then AWS_REGION is required. */
function embedLambdaSettings() {
  const name = optionalValue('EMBED_LAMBDA_NAME');
  return name ? { name, region: requireEnv('AWS_REGION') } : undefined;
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
  s3: s3Settings(),
  embedLambda: embedLambdaSettings(),
  geocodingUrl: optionalEnv('GEOCODING_URL', 'https://photon.komoot.io/api/'),
  geminiApiKey: optionalValue('GEMINI_API_KEY'),
  geminiEmbedModel: optionalValue('GEMINI_EMBED_MODEL'),
  embedBatchSize: parseInt(optionalEnv('EMBED_BATCH_SIZE', '20'), 10),
  hostingerApiKey: optionalValue('HOSTINGER_API_KEY'),
  hostingerChatModel: optionalValue('HOSTINGER_CHAT_MODEL'),
  chatReasoningEffort: optionalEnv('CHAT_REASONING_EFFORT', 'none'),
} as const;
