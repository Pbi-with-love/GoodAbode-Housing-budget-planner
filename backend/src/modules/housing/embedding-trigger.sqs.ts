import type { SQSClient } from '@aws-sdk/client-sqs';
import type { EmbeddingTrigger } from './embedding-trigger.js';

export class SqsEmbeddingTrigger implements EmbeddingTrigger {
  constructor(
    private readonly client: Pick<SQSClient, 'send'>,
    private readonly queueUrl: string,
  ) {}

  requestRefresh(): void {
    throw new Error('not implemented');
  }
}
