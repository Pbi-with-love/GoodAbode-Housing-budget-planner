import { InvokeCommand } from '@aws-sdk/client-lambda';
import { LambdaEmbeddingTrigger } from '../../../src/modules/housing/embedding-trigger.lambda.js';
import { createEmbeddingTrigger } from '../../../src/modules/housing/embedding-trigger.factory.js';
import { noEmbeddingTrigger } from '../../../src/modules/housing/embedding-trigger.js';

afterEach(() => vi.restoreAllMocks());

describe('LambdaEmbeddingTrigger', () => {
  it('invokes the function asynchronously', () => {
    const send = vi.fn().mockResolvedValue({});
    const trigger = new LambdaEmbeddingTrigger({ send }, 'sp-hephaestus-embed');

    expect(trigger.requestRefresh()).toBeUndefined();

    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0]![0] as InvokeCommand;
    expect(command).toBeInstanceOf(InvokeCommand);
    expect(command.input).toEqual({ FunctionName: 'sp-hephaestus-embed', InvocationType: 'Event' });
  });

  it('logs a failed invoke and does not throw', async () => {
    const err = new Error('denied');
    const send = vi.fn().mockRejectedValue(err);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const trigger = new LambdaEmbeddingTrigger({ send }, 'f');

    expect(() => trigger.requestRefresh()).not.toThrow();

    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    expect(log).toHaveBeenCalledWith('Embedding refresh invoke failed:', err);
  });

  it('logs a synchronous send error and does not throw', () => {
    const send = vi.fn(() => { throw new Error('boom'); });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const trigger = new LambdaEmbeddingTrigger({ send } as any, 'f');

    expect(() => trigger.requestRefresh()).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe('createEmbeddingTrigger', () => {
  it('is a no-op without settings', () => {
    expect(createEmbeddingTrigger({})).toBe(noEmbeddingTrigger);
  });

  it('picks Lambda when configured', () => {
    const trigger = createEmbeddingTrigger({ embedLambda: { name: 'f', region: 'eu-north-1' } });
    expect(trigger).toBeInstanceOf(LambdaEmbeddingTrigger);
  });
});
