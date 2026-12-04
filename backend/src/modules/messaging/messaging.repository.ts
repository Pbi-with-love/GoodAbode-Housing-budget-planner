import type postgres from 'postgres';
import { AppError } from '../../shared/errors.js';

export type PrivateMessage = { id: string; conversation_id: string; sender_id: string; content: string; created_at: string };
export type Conversation = {
  id: string; recipient: { id: string; name: string }; listing_id: string | null;
  listing_name: string | null; last_message: string | null; updated_at: string; unread_count: number;
};
type ConversationRow = Omit<Conversation, 'recipient'> & { recipient_id: string; recipient_name: string };
const present = ({ recipient_id, recipient_name, ...row }: ConversationRow): Conversation => ({
  ...row, recipient: { id: recipient_id, name: recipient_name },
});

export class MessagingRepository {
  constructor(private readonly sql: postgres.Sql) {}

  async recipient(input: { id?: string; email?: string }): Promise<{ id: string; name: string } | undefined> {
    const rows = input.id
      ? await this.sql<{ id: string; name: string }[]>`SELECT id, name FROM users WHERE id = ${input.id}`
      : await this.sql<{ id: string; name: string }[]>`SELECT id, name FROM users WHERE email = ${input.email!}`;
    return rows[0];
  }

  async start(actor: string, recipient: string, listing?: { id: string; name: string }): Promise<string> {
    return (await this.startDetailed(actor, recipient, listing)).id;
  }

  async startDetailed(actor: string, recipient: string, listing?: { id: string; name: string }, role?: string): Promise<{ id: string; created: boolean }> {
    const [one, two] = [actor, recipient].sort() as [string, string];
    return this.sql.begin(async tx => {
    if (listing && role) {
      const [current] = await tx<{ owner_id: string | null; status: string }[]>`SELECT owner_id, status FROM housing_options WHERE id = ${listing.id} FOR UPDATE`;
      if (!current || (current.status !== 'published' && role !== 'admin' && current.owner_id !== actor)) throw AppError.notFound('Housing option was not found.');
      if (!current.owner_id) throw AppError.conflict('This listing has no owner.', 'listing_owner_missing');
      if (current.owner_id !== recipient) throw AppError.badRequest('The listing owner has changed. Please retry.', 'recipient_mismatch');
    }
    const rows = await tx<{ id: string }[]>`
      INSERT INTO message_conversations (participant_one, participant_two, context_key, listing_id, listing_name)
      VALUES (${one}, ${two}, ${listing?.id ?? 'direct'}, ${listing?.id ?? null}, ${listing?.name ?? null})
      ON CONFLICT (participant_one, participant_two, context_key) DO NOTHING RETURNING id
    `;
    if (rows[0]) return { id: rows[0].id, created: true };
    const existing = await tx<{ id: string }[]>`SELECT id FROM message_conversations WHERE participant_one = ${one} AND participant_two = ${two} AND context_key = ${listing?.id ?? 'direct'}`;
    return { id: existing[0]!.id, created: false };
    });
  }

  async unreadCount(actor: string): Promise<number> {
    const [row] = await this.sql<{ count: number }[]>`
      SELECT COUNT(*)::int AS count FROM private_messages m
      JOIN message_conversations c ON c.id = m.conversation_id
      WHERE (c.participant_one = ${actor} OR c.participant_two = ${actor})
        AND NOT (CASE WHEN c.participant_one = ${actor} THEN c.one_hidden ELSE c.two_hidden END)
        AND m.sender_id <> ${actor}
        AND m.created_at > COALESCE(CASE WHEN c.participant_one = ${actor}
          THEN c.one_read_at ELSE c.two_read_at END, '-infinity'::timestamptz)
    `;
    return row?.count ?? 0;
  }

  async list(actor: string, page: number, pageSize: number): Promise<{ items: Conversation[]; total: number }> {
    const rows = await this.sql<ConversationRow[]>`
      SELECT c.id, c.listing_id, c.listing_name, c.updated_at,
        u.id AS recipient_id, u.name AS recipient_name,
        (SELECT content FROM private_messages m WHERE m.conversation_id = c.id ORDER BY created_at DESC, id DESC LIMIT 1) AS last_message,
        (SELECT COUNT(*)::int FROM private_messages m WHERE m.conversation_id = c.id AND m.sender_id <> ${actor}
          AND m.created_at > COALESCE(CASE WHEN c.participant_one = ${actor} THEN c.one_read_at ELSE c.two_read_at END, '-infinity'::timestamptz)) AS unread_count
      FROM message_conversations c
      JOIN users u ON u.id = CASE WHEN c.participant_one = ${actor} THEN c.participant_two ELSE c.participant_one END
      WHERE (c.participant_one = ${actor} OR c.participant_two = ${actor})
        AND NOT (CASE WHEN c.participant_one = ${actor} THEN c.one_hidden ELSE c.two_hidden END)
      ORDER BY c.updated_at DESC, c.id LIMIT ${pageSize} OFFSET ${(page - 1) * pageSize}
    `;
    const counts = await this.sql<{ total: number }[]>`SELECT COUNT(*)::int AS total FROM message_conversations
      WHERE (participant_one = ${actor} OR participant_two = ${actor})
        AND NOT (CASE WHEN participant_one = ${actor} THEN one_hidden ELSE two_hidden END)`;
    return { items: rows.map(present), total: counts[0]!.total };
  }

  async get(actor: string, id: string): Promise<Conversation | undefined> {
    const rows = await this.sql<ConversationRow[]>`
      SELECT c.id, c.listing_id, c.listing_name, c.updated_at, u.id AS recipient_id, u.name AS recipient_name,
        NULL::text AS last_message, 0::int AS unread_count
      FROM message_conversations c
      JOIN users u ON u.id = CASE WHEN c.participant_one = ${actor} THEN c.participant_two ELSE c.participant_one END
      WHERE c.id = ${id} AND (c.participant_one = ${actor} OR c.participant_two = ${actor})
    `;
    return rows[0] ? present(rows[0]) : undefined;
  }

  async messages(actor: string, id: string, before?: string): Promise<PrivateMessage[] | undefined> {
    if (!(await this.get(actor, id))) return undefined;
    return this.sql<PrivateMessage[]>`
      SELECT m.id, m.conversation_id, m.sender_id, m.content, m.created_at FROM private_messages m
      WHERE m.conversation_id = ${id} AND (${before ?? null}::uuid IS NULL OR (m.created_at, m.id) < (
        SELECT created_at, id FROM private_messages WHERE id = ${before ?? null} AND conversation_id = ${id}
      )) ORDER BY m.created_at DESC, m.id DESC LIMIT 51
    `;
  }

  async send(actor: string, id: string, content: string, clientId: string): Promise<PrivateMessage | undefined> {
    return (await this.sendDetailed(actor, id, content, clientId))?.message;
  }

  async sendDetailed(actor: string, id: string, content: string, clientId: string): Promise<{ message: PrivateMessage; created: boolean; participants: string[] } | undefined> {
    return this.sql.begin(async tx => {
      const allowed = await tx<{ participant_one: string; participant_two: string }[]>`SELECT participant_one, participant_two FROM message_conversations WHERE id = ${id}
        AND (participant_one = ${actor} OR participant_two = ${actor}) FOR UPDATE`;
      if (!allowed.length) return undefined;
      const rows = await tx<PrivateMessage[]>`
        INSERT INTO private_messages (conversation_id, sender_id, content, client_id)
        VALUES (${id}, ${actor}, ${content}, ${clientId})
        ON CONFLICT (conversation_id, sender_id, client_id) DO NOTHING
        RETURNING id, conversation_id, sender_id, content, created_at
      `;
      if (rows[0]) {
        await tx`UPDATE message_conversations SET updated_at = ${rows[0].created_at}, one_hidden = false, two_hidden = false WHERE id = ${id}`;
        return { message: rows[0], created: true, participants: [allowed[0]!.participant_one, allowed[0]!.participant_two] };
      }
      const existing = await tx<PrivateMessage[]>`SELECT id, conversation_id, sender_id, content, created_at
        FROM private_messages WHERE conversation_id = ${id} AND sender_id = ${actor} AND client_id = ${clientId}`;
      return existing[0] ? { message: existing[0], created: false, participants: [allowed[0]!.participant_one, allowed[0]!.participant_two] } : undefined;
    });
  }

  async hide(actor: string, id: string): Promise<boolean> {
    const rows = await this.sql`
      UPDATE message_conversations SET
        one_hidden = CASE WHEN participant_one = ${actor} THEN true ELSE one_hidden END,
        two_hidden = CASE WHEN participant_two = ${actor} THEN true ELSE two_hidden END,
        one_read_at = CASE WHEN participant_one = ${actor} THEN GREATEST(one_read_at,
          (SELECT MAX(created_at) FROM private_messages WHERE conversation_id = ${id})) ELSE one_read_at END,
        two_read_at = CASE WHEN participant_two = ${actor} THEN GREATEST(two_read_at,
          (SELECT MAX(created_at) FROM private_messages WHERE conversation_id = ${id})) ELSE two_read_at END
      WHERE id = ${id} AND (participant_one = ${actor} OR participant_two = ${actor}) RETURNING id
    `;
    return rows.length > 0;
  }

  async markRead(actor: string, id: string, messageId: string): Promise<boolean> {
    const rows = await this.sql`
      UPDATE message_conversations c SET
        one_read_at = CASE WHEN c.participant_one = ${actor} THEN GREATEST(c.one_read_at, m.created_at) ELSE c.one_read_at END,
        two_read_at = CASE WHEN c.participant_two = ${actor} THEN GREATEST(c.two_read_at, m.created_at) ELSE c.two_read_at END
      FROM private_messages m WHERE c.id = ${id} AND m.id = ${messageId} AND m.conversation_id = c.id
        AND (c.participant_one = ${actor} OR c.participant_two = ${actor}) RETURNING c.id
    `;
    return rows.length > 0;
  }
}
