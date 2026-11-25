import type { Content, Part } from '@google/genai';
import { AppError } from '../../shared/errors.js';
import { PageQuery, type Page } from '../../shared/pagination.js';
import type { Role } from '../user/user.model.js';
import { TOOL_DECLARATIONS, type ToolRunner } from './chat-tools.js';
import { ChatBody, RenameBody, type ChatMessage, type Conversation, type ToolCallLog } from './chat.model.js';
import { SYSTEM_PROMPT } from './chat.prompt.js';
import type { ConversationRepository } from './conversation.repository.js';
import type { GeminiClient } from './gemini.client.js';
import { GroundedText, SourceTable, numbersIn, textNumbers } from './grounding.js';

const HISTORY = 10;
const MAX_ROUNDS = 3;
const MAX_TOOL_CALLS = 5;
const STATUS: Record<string, string> = {
  search: 'Searching listings…',
  filter_listings: 'Filtering listings…',
  get_listings: 'Reading listing details…',
  place_distance: 'Measuring distances…',
  saved_homes: 'Reading your saved homes…',
};
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const notFound = () => AppError.notFound('Conversation was not found.', 'conversation_not_found');

type ChatUser = { id: string; role: Role };
export type Turn = {
  user: ChatUser; conversation: Conversation; text: string; user_message_id: string | null; history: ChatMessage[];
};

/** Stored message as Gemini text; earlier answers carry their source list so "those two" can be looked up. */
function toContent(m: ChatMessage): Content {
  const sources = m.cited_sources.map((s) => `[${s.n}] ${s.kind} ${s.id} "${s.title}"`).join('; ');
  const text = m.role === 'assistant' && sources ? `${m.content}\n\nSources: ${sources}` : m.content;
  return { role: m.role === 'user' ? 'user' : 'model', parts: [{ text }] };
}

export class ChatService {
  constructor(
    private readonly repo: ConversationRepository,
    private readonly gemini: GeminiClient | null,
    private readonly tools: (user: ChatUser, sources: SourceTable) => ToolRunner,
  ) {}

  get enabled(): boolean {
    return this.gemini !== null;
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
  async run(turn: Turn, send: (event: string, data: object) => void, signal: AbortSignal): Promise<void> {
    const sources = new SourceTable();
    const verified = { numbers: new Set(textNumbers(turn.text)), ids: new Set<string>() };
    const grounded = new GroundedText(verified, sources);
    const runner = this.tools(turn.user, sources);
    const toolCalls: ToolCallLog[] = [];
    const contents: Content[] = [...turn.history.filter((m) => m.content).map(toContent), { role: 'user', parts: [{ text: turn.text }] }];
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
    try {
      for (let round = 1; round <= MAX_ROUNDS; round++) {
        let model: Content | undefined;
        rounds = round;
        const stream = this.gemini!.streamChat({
          system: SYSTEM_PROMPT, contents: [...contents], tools: TOOL_DECLARATIONS, signal, forceText: round === MAX_ROUNDS,
        });
        for await (const ev of stream) {
          if (signal.aborted) break;
          if (ev.type === 'text') emit(grounded.push(ev.text));
          else {
            model = ev.content;
            finishReason = ev.finishReason;
          }
        }
        if (signal.aborted) {
          await save('stopped');
          return;
        }
        const calls = (model?.parts ?? []).flatMap((p: Part) => (p.functionCall ? [p.functionCall] : []));
        if (calls.length === 0 || round === MAX_ROUNDS) break;
        const parts: Part[] = [];
        for (const [i, c] of calls.entries()) {
          let response: Record<string, unknown> = { error: 'too many tool calls' };
          if (i < MAX_TOOL_CALLS) {
            send('status', { tool: c.name, text: STATUS[c.name ?? ''] ?? 'Working…' });
            const out = await runner.run(c.name ?? '', c.args);
            toolCalls.push(out.log);
            numbersIn(out.result).forEach((n) => verified.numbers.add(n));
            for (const m of JSON.stringify(out.result).matchAll(UUID)) verified.ids.add(m[0]);
            response = out.result as Record<string, unknown>;
          }
          parts.push({ functionResponse: { ...(c.id && { id: c.id }), name: c.name, response } });
        }
        contents.push(model!, { role: 'user', parts });
      }
      emit(grounded.end());
      if (emitted === '') {
        console.warn(`Assistant gave an empty answer: rounds=${rounds} tools=[${toolCalls.map((t) => t.name)}] finishReason=${finishReason}`);
        const saved = await save('failed');
        send('error', { code: 'assistant_failed', message: 'The assistant could not answer. Try again.', message_id: saved.id });
        return;
      }
      send('sources', { sources: sources.cited(emitted) });
      const saved = await save('complete');
      send('done', { message_id: saved.id });
    } catch (err) {
      try {
        if (signal.aborted) {
          await save('stopped');
          return;
        }
        console.error('Assistant chat failed:', err);
        const saved = await save('failed');
        send('error', { code: 'assistant_failed', message: 'The assistant could not answer. Try again.', message_id: saved.id });
      } catch (e) {
        console.error('Assistant could not store the failed message:', e);
      }
    }
  }
}
