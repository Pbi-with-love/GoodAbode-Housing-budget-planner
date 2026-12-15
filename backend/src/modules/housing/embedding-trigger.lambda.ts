import { InvokeCommand, type LambdaClient } from '@aws-sdk/client-lambda';
import type { EmbeddingTrigger } from './embedding-trigger.js';

export class LambdaEmbeddingTrigger implements EmbeddingTrigger {
  constructor(
    private readonly client: Pick<LambdaClient, 'send'>,
    private readonly functionName: string,
  ) {}

  /** Fire and forget: a failed invoke is logged and never reaches the listing write. */
  requestRefresh(): void {
    const failed = (err: unknown) => console.error('Embedding refresh invoke failed:', err);
    try {
      void Promise.resolve(
        this.client.send(new InvokeCommand({ FunctionName: this.functionName, InvocationType: 'Event' })),
      ).catch(failed);
    } catch (err) {
      failed(err);
    }
  }
}
