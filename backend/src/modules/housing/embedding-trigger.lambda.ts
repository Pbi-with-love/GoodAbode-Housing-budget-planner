import type { LambdaClient } from '@aws-sdk/client-lambda';
import type { EmbeddingTrigger } from './embedding-trigger.js';

export class LambdaEmbeddingTrigger implements EmbeddingTrigger {
  constructor(
    private readonly client: Pick<LambdaClient, 'send'>,
    private readonly functionName: string,
  ) {}

  requestRefresh(): void {
    throw new Error('not implemented');
  }
}
