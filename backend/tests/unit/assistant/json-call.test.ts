import { jsonCallFrom } from '../../../src/modules/assistant/llm/json-call.js';
import { assistant, call, done, fakeChat, say } from './fake-chat.js';

const signal = new AbortController().signal;
const req = { name: 'pick', system: 'S', user: 'U', schema: { type: 'object' }, signal };
const run = (rounds: any[][], failOnRound?: number) => {
  const chat = fakeChat();
  chat.rounds = rounds;
  if (failOnRound) chat.failOnRound = failOnRound;
  return { chat, result: jsonCallFrom(chat)(req) };
};

describe('jsonCallFrom', () => {
  it('forces the named tool', async () => {
    const { chat, result } = run([[done(assistant(null, call('pick', { a: 1 })))]]);
    await result;
    expect(chat.requests[0]).toEqual({
      messages: [{ role: 'system', content: 'S' }, { role: 'user', content: 'U' }],
      tools: [{ type: 'function', function: { name: 'pick', description: 'Return the result as arguments.', parameters: { type: 'object' } } }],
      toolChoice: { type: 'function', function: { name: 'pick' } },
      signal,
    });
  });

  it('returns the parsed arguments', async () => {
    await expect(run([[done(assistant(null, call('pick', { a: 1 })))]]).result).resolves.toEqual({ a: 1 });
  });

  it('ignores text and other calls', async () => {
    const { result } = run([[say('hi'), done(assistant('hi', call('other', { b: 2 }, 'c0'), call('pick', { a: 1 }, 'c1')))]]);
    await expect(result).resolves.toEqual({ a: 1 });
  });

  it.each([
    [[done(assistant('only text'))]],
    [[done(assistant(null, call('other', {})))]],
  ])('rejects without the named call', async (events) => {
    await expect(run([events]).result).rejects.toThrow(/pick/);
  });

  it('rejects when the stream has no done event', async () => {
    await expect(run([[say('x')]]).result).rejects.toThrow();
  });

  it('rejects invalid JSON arguments', async () => {
    await expect(run([[done(assistant(null, call('pick', '{"a":')))]]).result).rejects.toThrow();
  });

  it.each(['[1]', '"x"', 'null'])('rejects non-object arguments %s', async (args) => {
    await expect(run([[done(assistant(null, call('pick', args)))]]).result).rejects.toThrow();
  });

  it('passes model errors through', async () => {
    await expect(run([[say('x'), done(assistant(null))]], 1).result).rejects.toThrow('chat model down');
  });
});
