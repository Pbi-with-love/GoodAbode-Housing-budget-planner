import { z } from 'zod';
import type { DroppedFilter } from '../retrieval/listing-filters.js';

export type SourceKind = 'listing' | 'knowledge' | 'place';
export type CitedSource = { n: number; kind: SourceKind; id: string; title: string; url: string | null };
export type Conversation = { id: string; title: string; created_at: string; updated_at: string };
export type MessageStatus = 'complete' | 'streaming' | 'stopped' | 'failed';
export type ChatMessage = {
  id: string; role: 'user' | 'assistant'; content: string; cited_sources: CitedSource[];
  status: MessageStatus; created_at: string;
};
export type ToolCallLog = { name: string; args: unknown; dropped_filters?: DroppedFilter[]; error?: string };

export const ChatBody = z
  .object({
    conversation_id: z.string().uuid().optional(),
    message: z.string().trim().min(1, 'Message must be 1 to 2000 characters.').max(2000, 'Message must be 1 to 2000 characters.').optional(),
    retry: z.literal(true).optional(),
  })
  .strict()
  .refine((b) => (b.message !== undefined) !== (b.retry === true), 'Send either a message or retry.')
  .refine((b) => !b.retry || b.conversation_id !== undefined, 'Retry needs a conversation_id.');

export const RenameBody = z.object({ title: z.string().trim().min(1, 'Title must be 1 to 100 characters.').max(100, 'Title must be 1 to 100 characters.') });
