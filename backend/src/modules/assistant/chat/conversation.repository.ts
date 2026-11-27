import type postgres from 'postgres';
import type { PageParams } from '../../../shared/pagination.js';
import { offsetOf } from '../../../shared/pagination.js';
import type { ChatMessage, Conversation, ToolCallLog } from './chat.model.js';

type ConvRow = Omit<Conversation, 'created_at' | 'updated_at'> & { created_at: Date; updated_at: Date };
type MsgRow = Omit<ChatMessage, 'created_at'> & { created_at: Date };
const toConv = (r: ConvRow): Conversation => ({
  id: r.id, title: r.title, created_at: new Date(r.created_at).toISOString(), updated_at: new Date(r.updated_at).toISOString(),
});
const toMsg = (r: MsgRow): ChatMessage => ({
  id: r.id, role: r.role, content: r.content, cited_sources: r.cited_sources, status: r.status,
  created_at: new Date(r.created_at).toISOString(),
});

export class ConversationRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async create(userId: string, title: string): Promise<Conversation> {
    const [row] = await this.sql<ConvRow[]>`
      INSERT INTO assistant_conversations (user_id, title) VALUES (${userId}, ${title})
      RETURNING id, title, created_at, updated_at`;
    return toConv(row!);
  }

  async get(id: string, userId: string): Promise<Conversation | undefined> {
    const [row] = await this.sql<ConvRow[]>`
      SELECT id, title, created_at, updated_at FROM assistant_conversations WHERE id = ${id} AND user_id = ${userId}`;
    return row && toConv(row);
  }

  async list(userId: string, page: PageParams): Promise<{ items: Conversation[]; total: number }> {
    const rows = await this.sql<ConvRow[]>`
      SELECT id, title, created_at, updated_at FROM assistant_conversations WHERE user_id = ${userId}
      ORDER BY updated_at DESC, id LIMIT ${page.page_size} OFFSET ${offsetOf(page)}`;
    const [count] = await this.sql<{ total: number }[]>`
      SELECT count(*)::int AS total FROM assistant_conversations WHERE user_id = ${userId}`;
    return { items: rows.map(toConv), total: count?.total ?? 0 };
  }

  async rename(id: string, userId: string, title: string): Promise<Conversation | undefined> {
    const [row] = await this.sql<ConvRow[]>`
      UPDATE assistant_conversations SET title = ${title}, updated_at = now()
      WHERE id = ${id} AND user_id = ${userId} RETURNING id, title, created_at, updated_at`;
    return row && toConv(row);
  }

  async delete(id: string, userId: string): Promise<boolean> {
    const rows = await this.sql`DELETE FROM assistant_conversations WHERE id = ${id} AND user_id = ${userId} RETURNING id`;
    return rows.length > 0;
  }

  async messages(conversationId: string): Promise<ChatMessage[]> {
    const rows = await this.sql<MsgRow[]>`
      SELECT id, role, content, cited_sources, status, created_at FROM assistant_messages
      WHERE conversation_id = ${conversationId} ORDER BY created_at, id`;
    return rows.map(toMsg);
  }

  async recentMessages(conversationId: string, n: number): Promise<ChatMessage[]> {
    const rows = await this.sql<MsgRow[]>`
      SELECT id, role, content, cited_sources, status, created_at FROM assistant_messages
      WHERE conversation_id = ${conversationId} ORDER BY created_at DESC, id DESC LIMIT ${n}`;
    return rows.map(toMsg).reverse();
  }

  async lastMessage(conversationId: string): Promise<ChatMessage | undefined> {
    const [row] = await this.sql<MsgRow[]>`
      SELECT id, role, content, cited_sources, status, created_at FROM assistant_messages
      WHERE conversation_id = ${conversationId} ORDER BY created_at DESC, id DESC LIMIT 1`;
    return row && toMsg(row);
  }

  /** Inserts the message and bumps the conversation in one statement. jsonb goes through ::text (postgres.js double-encodes objects). */
  async addMessage(
    conversationId: string,
    m: Pick<ChatMessage, 'role' | 'content' | 'cited_sources' | 'status'> & { tool_calls: ToolCallLog[] },
  ): Promise<ChatMessage> {
    const [row] = await this.sql<MsgRow[]>`
      WITH ins AS (
        INSERT INTO assistant_messages (conversation_id, role, content, tool_calls, cited_sources, status)
        VALUES (${conversationId}, ${m.role}, ${m.content}, ${JSON.stringify(m.tool_calls)}::text::jsonb,
                ${JSON.stringify(m.cited_sources)}::text::jsonb, ${m.status})
        RETURNING id, role, content, cited_sources, status, created_at
      ), bump AS (
        UPDATE assistant_conversations SET updated_at = now() WHERE id = ${conversationId}
      )
      SELECT * FROM ins`;
    return toMsg(row!);
  }

  async deleteMessage(id: string): Promise<void> {
    await this.sql`DELETE FROM assistant_messages WHERE id = ${id}`;
  }
}
