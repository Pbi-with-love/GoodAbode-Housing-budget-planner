import { SendMessageCommand, type SQSClient } from '@aws-sdk/client-sqs';
import type { EmbeddingTrigger } from './embedding-trigger.js';

export class SqsEmbeddingTrigger implements EmbeddingTrigger {
  constructor(
    private readonly client: Pick<SQSClient, 'send'>,
    private readonly queueUrl: string,
  ) {}

  /** Fire and forget: a failed send is logged and never reaches the listing write. */
  requestRefresh(): void {
    const failed = (err: unknown) => console.error('Embedding refresh enqueue failed:', err);
    try {
      void Promise.resolve(
        this.client.send(
          new SendMessageCommand({ QueueUrl: this.queueUrl, MessageBody: JSON.stringify({ reason: 'listing-changed' }) }),
        ),
      ).catch(failed);
    } catch (err) {
      failed(err);
    }
  }
}
