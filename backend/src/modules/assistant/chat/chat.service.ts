import { AppError } from '../../../shared/errors.js';
import { PageQuery, type Page } from '../../../shared/pagination.js';
import type { Role } from '../../user/user.model.js';
import { TOOL_DECLARATIONS, type ToolRunner } from './chat-tools.js';
import { ChatBody, RenameBody, type ChatMessage, type Conversation, type ToolCallLog } from './chat.model.js';
import { SYSTEM_PROMPT } from './chat.prompt.js';
import type { ConversationRepository } from './conversation.repository.js';
import type { AssistantMessage, ChatMessage as LlmMessage, ChatModel } from '../llm/chat-model.js';
import { groundToolArgs } from './filter-grounding.js';
import { GroundedText, SourceTable, numbersIn, textNumbers } from './grounding.js';

const HISTORY = 10;
const MAX_ROUNDS = 3;
const MAX_TOOL_CALLS = 5;
const STATUS: Record<string, string> = {
  search: 'Searching…',
  filter_listings: 'Filtering listings…',
  get_listings: 'Reading listing details…',
  place_distance: 'Measuring distances…',
  saved_homes: 'Reading your saved homes…',
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const RETRY_WAITS = [1000, 3000];
const FAILED = 'The assistant could not answer. Try again.';
const BUSY = 'The assistant is busy right now. Try again in a moment.';
const TOO_LONG = 'The assistant took too long. Try again.';
const isTransient = (e: unknown) => {
  const { status, message } = e as { status?: number; message?: string };
  return status === 503 || status === 429 || /UNAVAILABLE|RESOURCE_EXHAUSTED/.test(String(message));
};
const realSleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done);
  });
const notFound = () => AppError.notFound('Conversation was not found.', 'conversation_not_found');

type ChatUser = { id: string; role: Role };
export type Turn = {
  user: ChatUser; conversation: Conversation; text: string; user_message_id: string | null; history: ChatMessage[];
};

/** Stored message as an OpenAI chat message; earlier answers carry their source list so "those two" can be looked up. */
function toMessage(m: ChatMessage): LlmMessage {
  const sources = m.cited_sources.map((s) => `[${s.n}] ${s.kind} ${s.id} "${s.title}"`).join('; ');
  const text = m.role === 'assistant' && sources ? `${m.content}\n\nSources: ${sources}` : m.content;
  return m.role === 'user' ? { role: 'user', content: text } : { role: 'assistant', content: text };
}

export class ChatService {
  constructor(
    private readonly repo: ConversationRepository,
    private readonly chat: ChatModel | null,
    private readonly tools: (user: ChatUser, sources: SourceTable) => ToolRunner,
    private readonly opts: { sleep?: (ms: number, signal?: AbortSignal) => Promise<void>; deadlineMs?: number } = {},
  ) {}

  get enabled(): boolean {
    return this.chat !== null;
  }

  async list(userId: string, query: unknown): Promise<Page<Conversation>> {
    const params = PageQuery.safeParse(query);
    if (!params.success) throw AppError.badRequest(params.error.errors[0]!.message);
    return { ...(await this.repo.list(userId, params.data)), ...params.data };
  }

  async get(userId: string, id: string): Promise<Conversation & { messages: ChatMessage[] }> {
    const conversation = await this.repo.get(id, userId);
    if (!conversation) throw notFound();
    return { ...conversation, messages: await this.repo.messages(id) };
  }

  async rename(userId: string, id: string, body: unknown): Promise<Conversation> {
    const parsed = RenameBody.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    const conversation = await this.repo.rename(id, userId, parsed.data.title);
    if (!conversation) throw notFound();
    return conversation;
  }

  async delete(userId: string, id: string): Promise<void> {
    if (!(await this.repo.delete(id, userId))) throw notFound();
  }

  /** Validates and does the DB writes before the stream opens; throws AppError. */
  async prepare(user: ChatUser, body: unknown): Promise<Turn> {
    const parsed = ChatBody.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.errors[0]!.message);
    const { conversation_id, message, retry } = parsed.data;
    const who = { id: user.id, role: user.role }; // never carry name or email further
    let conversation = conversation_id ? await this.repo.get(conversation_id, user.id) : undefined;
    if (conversation_id && !conversation) throw notFound();

    if (retry) {
      const last = await this.repo.lastMessage(conversation!.id);
      if (!last || (last.role === 'assistant' && last.status === 'complete')) {
        throw AppError.conflict('There is nothing to retry.', 'nothing_to_retry');
      }
      if (last.role === 'assistant') await this.repo.deleteMessage(last.id);
      const recent = await this.repo.recentMessages(conversation!.id, HISTORY + 1);
      const question = recent.pop()!;
      return { user: who, conversation: conversation!, text: question.content, user_message_id: null, history: recent };
    }

    const text = message!;
    const title = text.replace(/\s+/g, ' ');
    conversation ??= await this.repo.create(user.id, title.length > 60 ? title.slice(0, 59) + '…' : title);
    const history = await this.repo.recentMessages(conversation.id, HISTORY);
    const saved = await this.repo.addMessage(conversation.id, { role: 'user', content: text, tool_calls: [], cited_sources: [], status: 'complete' });
    return { user: who, conversation, text, user_message_id: saved.id, history };
  }

  /** Streams one answer through `send` and stores it. Never throws. */
  async run(turn: Turn, send: (event: string, data: object) => void, clientSignal: AbortSignal): Promise<void> {
    // `signal` aborts on client disconnect or when the turn deadline passes; `timedOut` tells them apart.
    const turnCtl = new AbortController();
    const signal = turnCtl.signal;
    const stop = () => turnCtl.abort();
    if (clientSignal.aborted) stop();
    clientSignal.addEventListener('abort', stop);
    let timedOut = false;
    let busy = false;
    let timer: NodeJS.Timeout | undefined;
    const deadline = new Promise<never>((_, reject) => {
      timer = setTimeout(() => {
        timedOut = true;
        stop();
        reject(new Error('turn deadline'));
      }, this.opts.deadlineMs ?? 90_000);
    });
    const sleep = this.opts.sleep ?? realSleep;
    const sources = new SourceTable();
    const verified = { numbers: new Set(textNumbers(turn.text)), ids: new Set<string>() };
    const grounded = new GroundedText(verified, sources);
    const runner = this.tools(turn.user, sources);
    const userTexts = [...turn.history.filter((m) => m.role === 'user').map((m) => m.content), turn.text];
    const toolCalls: ToolCallLog[] = [];
    const messages: LlmMessage[] = [
      { role: 'system', content: SYSTEM_PROMPT },
      ...turn.history.filter((m) => m.content).map(toMessage),
      { role: 'user', content: turn.text },
    ];
    let emitted = '';
    let rounds = 0;
    let finishReason: string | undefined;
    const emit = (t: string) => {
      if (!t) return;
      emitted += t;
      send('delta', { text: t });
    };
    const save = (status: 'complete' | 'stopped' | 'failed') =>
      this.repo.addMessage(turn.conversation.id, { role: 'assistant', content: emitted, tool_calls: toolCalls, cited_sources: sources.cited(emitted), status });

    send('conversation', { conversation_id: turn.conversation.id, title: turn.conversation.title, user_message_id: turn.user_message_id });
    const work = async () => {
      for (let round = 1; round <= MAX_ROUNDS; round++) {
        let model: AssistantMessage | undefined;
        rounds = round;
        for (let attempt = 0; ; attempt++) {
          let gotText = false;
          try {
            const stream = this.chat!.streamChat({
              messages: [...messages], tools: TOOL_DECLARATIONS, signal, ...(round === MAX_ROUNDS && { toolChoice: 'none' as const }),
            });
            for await (const ev of stream) {
              if (signal.aborted) break;
              if (ev.type === 'text') {
                gotText = true;
                emit(grounded.push(ev.text));
              } else {
                model = ev.message;
                finishReason = ev.finishReason;
              }
            }
            break;
          } catch (err) {
            if (signal.aborted || gotText || !isTransient(err)) throw err;
            if (attempt >= RETRY_WAITS.length) {
              busy = true;
              throw err;
            }
            console.warn(`Assistant retry ${attempt + 1} after status ${(err as { status?: number }).status ?? 'unknown'}`);
            await sleep(RETRY_WAITS[attempt]!, signal);
            if (signal.aborted) break;
          }
        }
        if (signal.aborted) return 'stopped' as const;
        const calls = model?.tool_calls ?? [];
        if (calls.length === 0 || round === MAX_ROUNDS) break;
        const replies: LlmMessage[] = [];
        for (const [i, c] of calls.entries()) {
          let content = JSON.stringify({ error: 'too many tool calls' });
          if (i < MAX_TOOL_CALLS) {
            const name = c.function.name;
            send('status', { tool: name, text: STATUS[name] ?? 'Working…' });
            let args: unknown = {};
            try { args = JSON.parse(c.function.arguments || '{}'); } catch { args = c.function.arguments; }
            const g = groundToolArgs(name, args, userTexts);
            const out = await runner.run(name, g.args);
            if (g.dropped.length) {
              const merged = [...g.dropped, ...(out.log.dropped_filters ?? [])];
              out.result = { ...out.result, dropped_filters: [...g.dropped, ...((out.result as { dropped_filters?: unknown[] }).dropped_filters ?? [])] };
              out.log = { ...out.log, args, dropped_filters: merged };
            }
            toolCalls.push(out.log);
            numbersIn(out.result).forEach((n) => verified.numbers.add(n));
            content = JSON.stringify(out.result);
            for (const m of content.matchAll(UUID)) verified.ids.add(m[0]);
          }
          replies.push({ role: 'tool', tool_call_id: c.id, content });
        }
        messages.push(model!, ...replies);
      }
      emit(grounded.end());
      return 'ok' as const;
    };
    const fail = async (message: string) => {
      const saved = await save('failed');
      send('error', { code: 'assistant_failed', message, message_id: saved.id });
    };

    try {
      const pending = work();
      pending.catch(() => {}); // after the deadline wins the race, a late rejection must not go unhandled
      const outcome = await Promise.race([pending, deadline]);
      if (outcome === 'stopped') {
        if (timedOut) return await fail(TOO_LONG);
        await save('stopped');
        return;
      }
      if (emitted === '') {
        console.warn(`Assistant gave an empty answer: rounds=${rounds} tools=[${toolCalls.map((t) => t.name)}] finishReason=${finishReason}`);
        return await fail(FAILED);
      }
      send('sources', { sources: sources.cited(emitted) });
      const saved = await save('complete');
      send('done', { message_id: saved.id });
    } catch (err) {
      try {
        if (timedOut) return await fail(TOO_LONG);
        if (signal.aborted) {
          await save('stopped');
          return;
        }
        console.error('Assistant chat failed:', err);
        await fail(busy ? BUSY : FAILED);
      } catch (e) {
        console.error('Assistant could not store the failed message:', e);
      }
    } finally {
      clearTimeout(timer);
      clientSignal.removeEventListener('abort', stop);
    }
  }
}
