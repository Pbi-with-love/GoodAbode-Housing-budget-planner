import { SendMessageCommand } from '@aws-sdk/client-sqs';
import { SqsEmbeddingTrigger } from '../../../src/modules/housing/embedding-trigger.sqs.js';
import { createEmbeddingTrigger } from '../../../src/modules/housing/embedding-trigger.factory.js';
import { noEmbeddingTrigger } from '../../../src/modules/housing/embedding-trigger.js';

afterEach(() => vi.restoreAllMocks());

const url = 'https://sqs.eu-north-1.amazonaws.com/123456789012/sp-hephaestus-embed-queue';

describe('SqsEmbeddingTrigger', () => {
  it('sends a refresh signal to the queue', () => {
    const send = vi.fn().mockResolvedValue({});
    const trigger = new SqsEmbeddingTrigger({ send }, url);

    expect(trigger.requestRefresh()).toBeUndefined();

    expect(send).toHaveBeenCalledTimes(1);
    const command = send.mock.calls[0]![0] as SendMessageCommand;
    expect(command).toBeInstanceOf(SendMessageCommand);
    expect(command.input).toEqual({ QueueUrl: url, MessageBody: '{"reason":"listing-changed"}' });
  });

  it('logs a failed send and does not throw', async () => {
    const err = new Error('denied');
    const send = vi.fn().mockRejectedValue(err);
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const trigger = new SqsEmbeddingTrigger({ send }, url);

    expect(() => trigger.requestRefresh()).not.toThrow();

    await vi.waitFor(() => expect(log).toHaveBeenCalledTimes(1));
    expect(log).toHaveBeenCalledWith('Embedding refresh enqueue failed:', err);
  });

  it('logs a synchronous send error and does not throw', () => {
    const send = vi.fn(() => { throw new Error('boom'); });
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    const trigger = new SqsEmbeddingTrigger({ send } as any, url);

    expect(() => trigger.requestRefresh()).not.toThrow();
    expect(log).toHaveBeenCalledTimes(1);
  });
});

describe('createEmbeddingTrigger', () => {
  it('is a no-op without settings', () => {
    expect(createEmbeddingTrigger({})).toBe(noEmbeddingTrigger);
  });

  it('picks SQS when configured', () => {
    const trigger = createEmbeddingTrigger({ embedQueue: { url: 'https://sqs.eu-north-1.amazonaws.com/1/q', region: 'eu-north-1' } } as any);
    expect(trigger).toBeInstanceOf(SqsEmbeddingTrigger);
  });
});
