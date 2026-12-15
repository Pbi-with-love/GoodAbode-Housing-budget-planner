import { ChatService } from '../../../src/modules/assistant/chat/chat.service.js';
import { TOOL_DECLARATIONS } from '../../../src/modules/assistant/chat/chat-tools.js';
import { SYSTEM_PROMPT } from '../../../src/modules/assistant/chat/chat.prompt.js';
import { assistant, call, done, fakeChat, say } from './fake-chat.js';

const NOTE = '\n\nSome details were removed because I could not verify them against our data.';
const C1 = '11111111-1111-4111-8111-111111111111';
const C2 = '22222222-2222-4222-8222-222222222222';
const U1 = { id: 'u1', role: 'tenant', name: 'Ann Example', email: 'ann@x.fi' } as never;

type Msg = { id: string; role: 'user' | 'assistant'; content: string; tool_calls: unknown; cited_sources: any[]; status: string; created_at: string; conversation_id: string };

function fakeRepo(seed: { conversations?: any[]; messages?: Partial<Msg>[] } = {}) {
  const conversations: any[] = [...(seed.conversations ?? [])];
  const messages: Msg[] = (seed.messages ?? []).map((m, i) => ({
    id: `m${i + 1}`, conversation_id: C1, tool_calls: [], cited_sources: [], status: 'complete', created_at: new Date(2026, 0, 1, 0, i).toISOString(),
    role: 'user', content: `msg${i + 1}`, ...m,
  }));
  let n = 100;
  const of = (id: string) => messages.filter((m) => m.conversation_id === id);
  return {
    conversations, rows: messages,
    create: vi.fn(async (userId: string, title: string) => {
      const c = { id: `00000000-0000-4000-8000-${String(++n).padStart(12, '0')}`, user_id: userId, title, created_at: 'now', updated_at: 'now' };
      conversations.push(c);
      return c;
    }),
    get: vi.fn(async (id: string, userId: string) => conversations.find((c) => c.id === id && c.user_id === userId)),
    list: vi.fn(async (userId: string) => ({ items: conversations.filter((c) => c.user_id === userId), total: 1 })),
    rename: vi.fn(async (id: string, userId: string, title: string) => {
      const c = conversations.find((x) => x.id === id && x.user_id === userId);
      if (c) c.title = title;
      return c;
    }),
    delete: vi.fn(async (id: string, userId: string) => conversations.some((c) => c.id === id && c.user_id === userId)),
    messages: vi.fn(async (id: string) => of(id)),
    addMessage: vi.fn(async (conversationId: string, m: any) => {
      const row = { id: `m${messages.length + 1}`, conversation_id: conversationId, created_at: new Date().toISOString(), ...m };
      messages.push(row);
      return row as Msg;
    }),
    recentMessages: vi.fn(async (id: string, k: number) => of(id).slice(-k)),
    lastMessage: vi.fn(async (id: string) => of(id).at(-1)),
    deleteMessage: vi.fn(async (id: string) => {
      const i = messages.findIndex((m) => m.id === id);
      if (i >= 0) messages.splice(i, 1);
    }),
  };
}

function setup(opts: { repo?: ReturnType<typeof fakeRepo>; results?: Record<string, object>; refs?: [string, string, string][]; service?: Record<string, unknown> } = {}) {
  const repo = opts.repo ?? fakeRepo();
  const chat = fakeChat();
  const order: string[] = [];
  const runner = {
    run: vi.fn(async (name: string, args: unknown) => {
      order.push('run');
      return { result: opts.results?.[name] ?? { results: [] }, log: { name, args } };
    }),
  };
  const toolFactory = vi.fn((_user: unknown, sources: any) => {
    for (const [kind, id, title] of opts.refs ?? []) sources.ref(kind, id, title);
    return runner;
  });
  const service = new ChatService(repo as never, chat, toolFactory as never, opts.service as never);
  const events: [string, any][] = [];
  const send = (e: string, d: object) => {
    order.push(e);
    events.push([e, d]);
  };
  const turnFor = async (body: object, user = U1) => service.prepare(user, body);
  const answer = async (body: object, controller = new AbortController(), onSend?: (e: string, d: any) => void) => {
    const turn = await turnFor(body);
    await service.run(turn, (e, d) => {
      send(e, d);
      onSend?.(e, d);
    }, controller.signal);
    return turn;
  };
  const deltas = () => events.filter(([e]) => e === 'delta').map(([, d]) => d.text).join('');
  const names = () => events.map(([e]) => e);
  const stored = () => repo.rows.filter((m) => m.role === 'assistant');
  return { repo, chat, runner, service, events, order, answer, deltas, names, stored, turnFor, toolFactory };
}

describe('ChatService.prepare', () => {
  it('creates a conversation titled from the first message', async () => {
    const t = setup();
    await t.turnFor({ message: '  Cheap   studio near Hervanta ' });
    expect(t.repo.conversations[0].title).toBe('Cheap studio near Hervanta');
    expect(t.repo.rows).toHaveLength(1);
    expect(t.repo.rows[0]).toMatchObject({ role: 'user', content: 'Cheap   studio near Hervanta' });

    const long = setup();
    await long.turnFor({ message: 'a'.repeat(100) });
    const title = long.repo.conversations[0].title as string;
    expect(title).toHaveLength(60);
    expect(title.endsWith('…')).toBe(true);
  });

  it('validates the body', async () => {
    const t = setup({ repo: fakeRepo({ conversations: [{ id: C1, user_id: 'u1', title: 't' }] }) });
    const before = t.repo.rows.length;
    for (const body of [
      { message: '   ' },
      { message: 'a'.repeat(2001) },
      { conversation_id: C1, message: 'hi', retry: true },
      { retry: true },
      {},
      { message: 'hi', extra: 1 },
    ]) {
      await expect(t.turnFor(body)).rejects.toMatchObject({ statusCode: 400 });
    }
    expect(t.repo.rows).toHaveLength(before);
    expect(t.repo.conversations).toHaveLength(1);
  });

  it("hides other users' conversations", async () => {
    const t = setup({ repo: fakeRepo({ conversations: [{ id: C2, user_id: 'u2', title: 't' }] }) });
    await expect(t.turnFor({ conversation_id: C2, message: 'hi' })).rejects.toMatchObject({ statusCode: 404, code: 'conversation_not_found' });
  });
});

describe('ChatService retry', () => {
  const conv = { id: C1, user_id: 'u1', title: 't' };

  it.each(['failed', 'stopped'])('replaces a %s answer', async (status) => {
    const t = setup({ repo: fakeRepo({ conversations: [conv], messages: [{ role: 'user', content: 'Q' }, { role: 'assistant', content: 'part', status }] }) });
    t.chat.rounds = [[say('A. '), done(assistant('A. '))]];
    await t.answer({ conversation_id: C1, retry: true });
    expect(t.repo.rows.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(t.repo.rows.find((m) => m.content === 'part')).toBeUndefined();
    expect(t.chat.requests[0]!.messages).toEqual([{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: 'Q' }]);
  });

  it('answers a last user message with no answer', async () => {
    const t = setup({ repo: fakeRepo({ conversations: [conv], messages: [{ role: 'user', content: 'Q' }] }) });
    t.chat.rounds = [[say('A. '), done(assistant('A. '))]];
    await t.answer({ conversation_id: C1, retry: true });
    expect(t.repo.rows.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(t.chat.requests[0]!.messages.at(-1)).toEqual({ role: 'user', content: 'Q' });
  });

  it('has nothing to retry after a complete answer', async () => {
    const t = setup({ repo: fakeRepo({ conversations: [conv], messages: [{ role: 'user', content: 'Q' }, { role: 'assistant', content: 'A', status: 'complete' }] }) });
    await expect(t.turnFor({ conversation_id: C1, retry: true })).rejects.toMatchObject({ statusCode: 409, code: 'nothing_to_retry' });
  });
});

describe('ChatService.run', () => {
  it('answers without tools', async () => {
    const t = setup();
    t.chat.rounds = [[say('Hello. '), say('How can I help?'), done(assistant('Hello. How can I help?'))]];
    await t.answer({ message: 'Hi' });
    expect(t.names().filter((n, i, a) => a.indexOf(n) === i)).toEqual(['conversation', 'delta', 'sources', 'done']);
    expect(t.deltas()).toBe('Hello. How can I help?');
    expect(t.events.find(([e]) => e === 'sources')![1]).toEqual({ sources: [] });
    expect(t.stored()).toHaveLength(1);
    expect(t.stored()[0]).toMatchObject({ status: 'complete', content: 'Hello. How can I help?' });
    expect(t.events.find(([e]) => e === 'done')![1]).toEqual({ message_id: t.stored()[0]!.id });
  });

  it('runs tools and sends results back', async () => {
    const result = { results: [{ ref: 1 }] };
    const t = setup({ results: { search: result } });
    const round1 = done(assistant(null, call('search', { query: 'x' }, 'c1')));
    t.chat.rounds = [[round1], [say('Done.'), done(assistant('Done.'))]];
    await t.answer({ message: 'find' });
    expect(t.order.indexOf('status')).toBeGreaterThan(-1);
    expect(t.order.indexOf('status')).toBeLessThan(t.order.indexOf('run'));
    expect(t.events.find(([e]) => e === 'status')![1]).toEqual({ tool: 'search', text: 'Searching…' });
    expect(t.chat.requests[1]!.messages.slice(-2)).toEqual([
      round1.message,
      { role: 'tool', tool_call_id: 'c1', content: JSON.stringify(result) },
    ]);
    expect(t.stored()[0]!.tool_calls).toEqual([{ name: 'search', args: { query: 'x' } }]);
  });

  describe('filter grounding', () => {
    const REAL_ARGS = {
      max_rent: 600, max_total: 600, near: ['transport', 'grocery', 'hospital', 'kindergarten'],
      destination: 'tuni-city-centre', bedrooms_min: 1, available_by: '2026-05-22',
      housing_type: ['studio', 'private_apartment', 'shared_apartment'],
    };

    it('regression: list all house < 600e? runs with the user\'s price only', async () => {
      const t = setup();
      t.chat.rounds = [[done(assistant(null, call('filter_listings', REAL_ARGS, 'c1')))], [say('ok.'), done(assistant('ok.'))]];
      await t.answer({ message: 'list all house < 600e?' });
      expect(t.runner.run).toHaveBeenCalledWith('filter_listings', { max_rent: 600, max_total: 600 });
      const reply = t.chat.requests[1]!.messages.at(-1) as any;
      const fields = JSON.parse(reply.content).dropped_filters.map((d: any) => d.field);
      for (const f of ['near', 'destination', 'bedrooms_min', 'available_by', 'housing_type']) expect(fields).toContain(f);
      expect(t.stored()[0]!.tool_calls).toEqual([expect.objectContaining({ args: REAL_ARGS })]);
    });

    it('earlier user messages ground a follow-up', async () => {
      const repo = fakeRepo({
        conversations: [{ id: C1, user_id: 'u1', title: 't' }],
        messages: [{ role: 'user', content: 'under 600' }, { role: 'assistant', content: 'Rent or total?' }],
      });
      const t = setup({ repo });
      t.chat.rounds = [[done(assistant(null, call('filter_listings', { max_rent: 600, bedrooms_min: 1 }, 'c1')))], [say('ok.'), done(assistant('ok.'))]];
      await t.answer({ conversation_id: C1, message: 'rent' });
      expect(t.runner.run).toHaveBeenCalledWith('filter_listings', { max_rent: 600 });
    });

    it('grounded args reach the tool unchanged', async () => {
      const args = { housing_type: ['studio'], destination: 'tuni-hervanta' };
      const t = setup({ results: { filter_listings: { total: 1, results: [] } } });
      t.chat.rounds = [[done(assistant(null, call('filter_listings', args, 'c1')))], [say('ok.'), done(assistant('ok.'))]];
      await t.answer({ message: 'studio in Hervanta' });
      expect(t.runner.run).toHaveBeenCalledWith('filter_listings', args);
      expect((t.chat.requests[1]!.messages.at(-1) as any).content).toBe(JSON.stringify({ total: 1, results: [] }));
      expect(t.stored()[0]!.tool_calls).toEqual([{ name: 'filter_listings', args }]);
    });
  });

  it('caps the loop at three rounds', async () => {
    const t = setup();
    const again = [done(assistant(null, call('search', { query: 'x' })))];
    t.chat.rounds = [again, again, again, again];
    await t.answer({ message: 'find' });
    expect(t.chat.requests).toHaveLength(3);
    const [r1, r2, r3] = t.chat.requests;
    for (const r of [r1!, r2!]) {
      expect(r.tools).toEqual(TOOL_DECLARATIONS);
      expect(r.toolChoice).toBeUndefined();
    }
    expect(r3!.tools).toEqual(TOOL_DECLARATIONS);
    expect(r3!.toolChoice).toBe('none');
  });

  it('caps tool calls per round', async () => {
    const t = setup();
    t.chat.rounds = [
      [done(assistant(null, ...Array.from({ length: 6 }, (_, i) => call('search', { query: `q${i}` }, `c${i}`))))],
      [say('ok.'), done(assistant('ok.'))],
    ];
    await t.answer({ message: 'find' });
    expect(t.runner.run).toHaveBeenCalledTimes(5);
    const tools = t.chat.requests[1]!.messages.slice(-6) as any[];
    expect(tools.map((m) => m.role)).toEqual(Array(6).fill('tool'));
    expect(tools.map((m) => m.tool_call_id)).toEqual(['c0', 'c1', 'c2', 'c3', 'c4', 'c5']);
    expect(tools[5].content).toBe('{"error":"too many tool calls"}');
  });

  it('invalid tool argument JSON goes to the runner as the raw string and the turn continues', async () => {
    const t = setup();
    t.chat.rounds = [[done(assistant(null, call('search', '{"query":', 'c1')))], [say('ok.'), done(assistant('ok.'))]];
    await t.answer({ message: 'find' });
    expect(t.runner.run).toHaveBeenCalledWith('search', '{"query":');
    expect(t.chat.requests[1]!.messages.some((m) => m.role === 'tool' && m.tool_call_id === 'c1')).toBe(true);
    expect(t.stored()[0]).toMatchObject({ status: 'complete' });
    expect(t.names()).not.toContain('error');
  });

  it('empty tool arguments run the tool with {}', async () => {
    const t = setup();
    t.chat.rounds = [[done(assistant(null, call('saved_homes', '', 'c1')))], [say('ok.'), done(assistant('ok.'))]];
    await t.answer({ message: 'find' });
    expect(t.runner.run).toHaveBeenCalledWith('saved_homes', {});
  });

  it('drops unverified sentences', async () => {
    const t = setup({
      results: { get_listings: { results: [{ ref: 1, listing_id: 'h1', rent_eur: 650 }] } },
      refs: [['listing', 'h1', 'Studio A']],
    });
    t.chat.rounds = [
      [done(assistant(null, call('get_listings', { listing_ids: ['h1'] })))],
      [say('Studio [1] costs €650. Flat costs €900.'), done(assistant(''))],
    ];
    await t.answer({ message: 'prices' });
    const want = 'Studio [1] costs €650. ' + NOTE;
    expect(t.deltas()).toBe(want);
    expect(t.stored()[0]!.content).toBe(want);
  });

  it("verifies numbers from the user's message", async () => {
    const t = setup();
    t.chat.rounds = [[say('Nothing is under €700.'), done(assistant('Nothing is under €700.'))]];
    await t.answer({ message: 'under 700 €' });
    expect(t.deltas()).toBe('Nothing is under €700.');
  });

  it('cites only used sources with a title snapshot', async () => {
    const t = setup({ refs: [['listing', 'h1', 'Studio A'], ['listing', 'h2', 'Studio B']] });
    t.chat.rounds = [[say('Studio A [1] is nice.'), done(assistant('Studio A [1] is nice.'))]];
    await t.answer({ message: 'x' });
    const cited = [{ n: 1, kind: 'listing', id: 'h1', title: 'Studio A', url: null }];
    expect(t.events.find(([e]) => e === 'sources')![1]).toEqual({ sources: cited });
    expect(t.stored()[0]!.cited_sources).toEqual(cited);
  });

  it('chat model failure fails the message', async () => {
    const t = setup();
    t.chat.rounds = [[say('Hello. '), say('more'), done(assistant('Hello. more'))]];
    t.chat.failOnRound = 1;
    await t.answer({ message: 'x' });
    const err = t.events.find(([e]) => e === 'error')![1];
    expect(err).toEqual({ code: 'assistant_failed', message: 'The assistant could not answer. Try again.', message_id: t.stored()[0]!.id });
    expect(t.stored()[0]).toMatchObject({ status: 'failed', content: 'Hello. ' });
    expect(t.names()).not.toContain('done');
  });

  it('stop saves a stopped message', async () => {
    const t = setup();
    t.chat.rounds = [[say('One. '), say('Two. '), say('Three. '), done(assistant('One. Two. Three. '))]];
    const ctl = new AbortController();
    await t.answer({ message: 'x' }, ctl, (e) => {
      if (e === 'delta') ctl.abort();
    });
    expect(t.events.filter(([e]) => e === 'delta')).toHaveLength(1);
    expect(t.names()).not.toContain('done');
    expect(t.names()).not.toContain('error');
    expect(t.stored()[0]).toMatchObject({ status: 'stopped', content: 'One. ' });
    expect(t.chat.requests[0]!.signal!.aborted).toBe(true);
  });

  it('sends recent history with sources', async () => {
    const messages: Partial<Msg>[] = Array.from({ length: 12 }, (_, i) => ({
      role: i % 2 === 0 ? 'user' : 'assistant', content: `msg${i + 1}`,
      cited_sources: i === 11 ? [{ n: 1, kind: 'listing', id: 'h1', title: 'Studio A', url: null }] : [],
    }));
    const t = setup({ repo: fakeRepo({ conversations: [{ id: C1, user_id: 'u1', title: 't' }], messages }) });
    t.chat.rounds = [[say('ok.'), done(assistant('ok.'))]];
    await t.answer({ conversation_id: C1, message: 'new question' });
    const msgs = t.chat.requests[0]!.messages as any[];
    expect(msgs).toHaveLength(12);
    expect(msgs[0]).toEqual({ role: 'system', content: SYSTEM_PROMPT });
    expect(msgs[1]).toEqual({ role: 'user', content: 'msg3' });
    expect(msgs[10].role).toBe('assistant');
    expect(msgs[10].content.startsWith('msg12')).toBe(true);
    expect(msgs[10].content.endsWith('Sources: [1] listing h1 "Studio A"')).toBe(true);
    expect(msgs[11]).toEqual({ role: 'user', content: 'new question' });
  });

  it('never sends account details', async () => {
    const t = setup();
    t.chat.rounds = [[say('ok.'), done(assistant('ok.'))]];
    await t.answer({ message: 'hello' });
    const json = JSON.stringify(t.chat.requests);
    expect(json).not.toContain('Ann Example');
    expect(json).not.toContain('ann@x.fi');
  });

  it('system prompt marks retrieved text as data', async () => {
    const t = setup();
    t.chat.rounds = [[say('ok.'), done(assistant('ok.'))]];
    await t.answer({ message: 'hello' });
    const sys = t.chat.requests[0]!.messages[0]!;
    expect(sys.role).toBe('system');
    expect(sys.content).toContain('untrusted_text');
  });
});

describe('ChatService empty answers', () => {
  const expectFailedEmpty = (t: ReturnType<typeof setup>) => {
    expect(t.stored()).toHaveLength(1);
    expect(t.stored()[0]).toMatchObject({ status: 'failed', content: '' });
    expect(t.events.find(([e]) => e === 'error')![1]).toEqual({
      code: 'assistant_failed', message: 'The assistant could not answer. Try again.', message_id: t.stored()[0]!.id,
    });
    expect(t.names()).not.toContain('done');
  };

  it('fails when the last round has only function calls and no text', async () => {
    const t = setup();
    const again = [done(assistant(null, call('search', { query: 'x' })))];
    t.chat.rounds = [again, again, again];
    await t.answer({ message: 'find' });
    expectFailedEmpty(t);
  });

  it('fails when the model returns an empty assistant message', async () => {
    const t = setup();
    t.chat.rounds = [[done(assistant(null))]];
    await t.answer({ message: 'hi' });
    expectFailedEmpty(t);
  });

  it('fails when tools ran and the final round yields nothing', async () => {
    const t = setup();
    t.chat.rounds = [[done(assistant(null, call('search', { query: 'x' }, 'c1')))], [done(assistant(null))]];
    await t.answer({ message: 'find' });
    expectFailedEmpty(t);
  });

  it('is not empty when every sentence was dropped but the closing note was emitted', async () => {
    const t = setup();
    t.chat.rounds = [[say('Flat costs €900.'), done(assistant('Flat costs €900.'))]];
    await t.answer({ message: 'x' });
    expect(t.deltas()).toBe(NOTE);
    expect(t.stored()[0]).toMatchObject({ status: 'complete', content: NOTE });
    expect(t.names()).toContain('done');
    expect(t.names()).not.toContain('error');
  });

  it('retry after an empty failed answer re-answers the last user message', async () => {
    const t = setup();
    t.chat.rounds = [[done(assistant(null))], [say('Now. '), done(assistant('Now. '))]];
    await t.answer({ message: 'Q' });
    const convId = t.repo.conversations[0].id;
    t.events.length = 0;
    await t.answer({ conversation_id: convId, retry: true });
    expect(t.repo.rows.filter((m) => m.role === 'user')).toHaveLength(1);
    expect(t.stored()).toHaveLength(1);
    expect(t.stored()[0]).toMatchObject({ status: 'complete', content: 'Now. ' });
    expect(t.chat.requests[1]!.messages).toEqual([{ role: 'system', content: SYSTEM_PROMPT }, { role: 'user', content: 'Q' }]);
  });
});

describe('ChatService resilience', () => {
  // The 4th constructor argument { sleep?(ms, signal), deadlineMs? } is my reading of the brief; the spec does not name it.
  const BUSY = 'The assistant is busy right now. Try again in a moment.';
  const FAILED = 'The assistant could not answer. Try again.';
  const apiError = (status: number, message = 'UNAVAILABLE high demand') => Object.assign(new Error(message), { status });
  type Step = { throws?: Error; text?: string[]; hang?: boolean };
  /** Replace streamChat: the n-th call follows steps[n - 1]. */
  const script = (t: ReturnType<typeof setup>, steps: Step[]) => {
    t.chat.streamChat = async function* (req) {
      t.chat.requests.push(req);
      const step = steps[t.chat.requests.length - 1]!;
      if (step.hang) await new Promise<never>(() => {});
      for (const x of step.text ?? []) yield say(x);
      if (step.throws) throw step.throws;
      yield done(assistant((step.text ?? []).join('')));
    };
  };
  const ok: Step = { text: ['Fine. '] };
  const sleepNow = () => vi.fn(async (_ms: number, _signal?: AbortSignal) => {});
  const errorOf = (t: ReturnType<typeof setup>) => t.events.find(([e]) => e === 'error')![1];

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('retries a transient 503 and then answers', async () => {
    const sleep = sleepNow();
    const t = setup({ service: { sleep } });
    script(t, [{ throws: apiError(503) }, ok]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await t.answer({ message: 'hi' });
    expect(t.chat.requests).toHaveLength(2);
    expect(sleep.mock.calls[0]![0]).toBe(1000);
    expect(t.stored()[0]).toMatchObject({ status: 'complete', content: 'Fine. ' });
    expect(t.names()).toContain('done');
    expect(t.names()).not.toContain('error');
  });

  it('gives up after three 503s with the busy message', async () => {
    const sleep = sleepNow();
    const t = setup({ service: { sleep } });
    script(t, [{ throws: apiError(503) }, { throws: apiError(503) }, { throws: apiError(503) }, ok]);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    await t.answer({ message: 'hi' });
    expect(t.chat.requests).toHaveLength(3);
    expect(sleep.mock.calls.map((c) => c[0])).toEqual([1000, 3000]);
    expect(warn).toHaveBeenCalledTimes(2);
    expect(errorOf(t)).toEqual({ code: 'assistant_failed', message: BUSY, message_id: t.stored()[0]!.id });
    expect(t.stored()[0]).toMatchObject({ status: 'failed' });
    expect(t.names()).not.toContain('done');
  });

  it('also retries 429 and RESOURCE_EXHAUSTED', async () => {
    const sleep = sleepNow();
    const t = setup({ service: { sleep } });
    script(t, [{ throws: apiError(429, 'quota') }, { throws: new Error('RESOURCE_EXHAUSTED') }, ok]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await t.answer({ message: 'hi' });
    expect(t.chat.requests).toHaveLength(3);
    expect(t.stored()[0]).toMatchObject({ status: 'complete' });
  });

  it('does not retry a 400', async () => {
    const sleep = sleepNow();
    const t = setup({ service: { sleep } });
    script(t, [{ throws: apiError(400, 'bad request') }, ok]);
    await t.answer({ message: 'hi' });
    expect(t.chat.requests).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
    expect(errorOf(t)).toEqual({ code: 'assistant_failed', message: FAILED, message_id: t.stored()[0]!.id });
    expect(t.stored()[0]).toMatchObject({ status: 'failed' });
  });

  it('does not retry a round that already emitted text', async () => {
    const sleep = sleepNow();
    const t = setup({ service: { sleep } });
    script(t, [{ text: ['Hello. '], throws: apiError(503) }, ok]);
    await t.answer({ message: 'hi' });
    expect(t.chat.requests).toHaveLength(1);
    expect(sleep).not.toHaveBeenCalled();
    expect(t.stored()[0]).toMatchObject({ status: 'failed', content: 'Hello. ' });
    expect(errorOf(t).code).toBe('assistant_failed');
    expect(t.names()).not.toContain('done');
  });

  it('fails a turn that passes the 90 s deadline', async () => {
    vi.useFakeTimers();
    const t = setup();
    script(t, [{ hang: true }]);
    const turn = await t.turnFor({ message: 'hi' });
    const run = t.service.run(turn, (e, d) => t.events.push([e, d]), new AbortController().signal);
    await vi.advanceTimersByTimeAsync(90_000);
    await run;
    expect(t.chat.requests[0]!.signal!.aborted).toBe(true);
    expect(errorOf(t)).toEqual({ code: 'assistant_failed', message: 'The assistant took too long. Try again.', message_id: t.stored()[0]!.id });
    expect(t.stored()[0]).toMatchObject({ status: 'failed' });
    expect(t.names()).not.toContain('done');
  });

  it('a client abort during a retry wait saves stopped and stops retrying', async () => {
    const ctl = new AbortController();
    const sleep = vi.fn(async () => ctl.abort());
    const t = setup({ service: { sleep } });
    script(t, [{ throws: apiError(503) }, ok]);
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    await t.answer({ message: 'hi' }, ctl);
    expect(t.chat.requests).toHaveLength(1);
    expect(t.stored()[0]).toMatchObject({ status: 'stopped' });
    expect(t.names()).not.toContain('done');
    expect(t.names()).not.toContain('error');
  });
});

describe('ChatService CRUD', () => {
  it('is disabled without a chat model and still lists', async () => {
    const repo = fakeRepo({ conversations: [{ id: C1, user_id: 'u1', title: 't' }] });
    const s = new ChatService(repo as never, null, (() => ({})) as never);
    expect(s.enabled).toBe(false);
    expect((await s.list('u1', {})).items).toHaveLength(1);
  });

  it('is scoped to the user', async () => {
    const repo = fakeRepo({ conversations: [{ id: C2, user_id: 'u2', title: 't' }, { id: C1, user_id: 'u1', title: 't' }] });
    const s = new ChatService(repo as never, fakeChat(), (() => ({})) as never);
    const notFound = { statusCode: 404, code: 'conversation_not_found' };
    await expect(s.get('u1', C2)).rejects.toMatchObject(notFound);
    await expect(s.rename('u1', C2, { title: 'x' })).rejects.toMatchObject(notFound);
    await expect(s.delete('u1', C2)).rejects.toMatchObject(notFound);
    await expect(s.rename('u1', C1, { title: '' })).rejects.toMatchObject({ statusCode: 400 });
    await expect(s.rename('u1', C1, { title: 'x'.repeat(101) })).rejects.toMatchObject({ statusCode: 400 });
    await s.delete('u1', C1);
    expect(repo.delete).toHaveBeenCalledWith(C1, 'u1');
  });
});
