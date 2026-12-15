import { LambdaClient } from '@aws-sdk/client-lambda';
import { noEmbeddingTrigger, type EmbeddingTrigger } from './embedding-trigger.js';
import { LambdaEmbeddingTrigger } from './embedding-trigger.lambda.js';

export function createEmbeddingTrigger(settings: { embedLambda?: { name: string; region: string } }): EmbeddingTrigger {
  const { embedLambda } = settings;
  if (!embedLambda) return noEmbeddingTrigger;
  // Credentials come from the SDK's default chain (AWS_ACCESS_KEY_ID / AWS_SECRET_ACCESS_KEY).
  return new LambdaEmbeddingTrigger(new LambdaClient({ region: embedLambda.region }), embedLambda.name);
}
