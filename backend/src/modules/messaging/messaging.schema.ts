import { z } from 'zod';
import { AppError } from '../../shared/errors.js';

export const StartConversation = z.object({
  recipient_id: z.string().uuid().optional(),
  recipient_email: z.string().trim().toLowerCase().email().max(254).optional(),
  listing_id: z.string().uuid().optional(),
}).strict().refine(v => !(v.recipient_id && v.recipient_email) && Boolean(v.listing_id || v.recipient_id || v.recipient_email), 'Choose one recipient or listing.');
export const SendMessage = z.object({
  content: z.string().trim().min(1, 'Enter a message.').max(2000, 'Messages can contain up to 2000 characters.'),
  client_id: z.string().uuid(),
}).strict();
export const MessageCursor = z.object({ before: z.string().uuid().optional() }).strict();
export const ReadMessage = z.object({ message_id: z.string().uuid() }).strict();
export function parse<S extends z.ZodTypeAny>(schema: S, input: unknown): z.output<S> {
  const result = schema.safeParse(input);
  if (!result.success) throw AppError.badRequest(result.error.errors[0]!.message);
  return result.data;
}
