import { SQSClient } from '@aws-sdk/client-sqs';
import { noEmbeddingTrigger, type EmbeddingTrigger } from './embedding-trigger.js';
import { SqsEmbeddingTrigger } from './embedding-trigger.sqs.js';

export function createEmbeddingTrigger(settings: { embedQueue?: { url: string; region: string } }): EmbeddingTrigger {
  const { embedQueue } = settings;
  if (!embedQueue) return noEmbeddingTrigger;
  // Credentials come from the SDK's default chain (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).
  return new SqsEmbeddingTrigger(new SQSClient({ region: embedQueue.region }), embedQueue.url);
}
