import type { User } from '../user/user.model.js';
import type { HousingService } from '../housing/housing.service.js';
import { AppError } from '../../shared/errors.js';
import { PageQuery } from '../../shared/pagination.js';
import { requiredUuid } from '../../shared/query.js';
import type { MessagingRepository } from './messaging.repository.js';
import { parse, StartConversation, SendMessage, MessageCursor, ReadMessage } from './messaging.schema.js';

const missing = () => AppError.notFound('Conversation was not found.', 'conversation_not_found');

export class MessagingService {
  constructor(private readonly repository: MessagingRepository, private readonly housing: Pick<HousingService, 'getVisible'>) {}

  async start(actor: User, body: unknown) {
    const input = parse(StartConversation, body);
    const recipient = await this.repository.recipient({ id: input.recipient_id, email: input.recipient_email });
    if (!recipient) throw AppError.notFound('No account found for this recipient.', 'recipient_not_found');
    if (recipient.id === actor.id) throw AppError.badRequest('Choose another user to message.');
    const listing = input.listing_id ? await this.housing.getVisible(input.listing_id, actor) : undefined;
    if (listing && listing.owner?.id !== recipient.id) throw AppError.badRequest('This recipient does not manage the listing.');
    const id = await this.repository.start(actor.id, recipient.id, listing);
    return this.get(actor.id, id);
  }

  async unreadCount(actor: string) {
    return { count: await this.repository.unreadCount(actor) };
  }

  async list(actor: string, query: unknown) {
    const page = parse(PageQuery, query);
    return { ...await this.repository.list(actor, page.page, page.page_size), ...page };
  }

  async get(actor: string, id: unknown) {
    const conversation = await this.repository.get(actor, requiredUuid(id, 'Conversation ID'));
    if (!conversation) throw missing();
    return conversation;
  }

  async messages(actor: string, rawId: unknown, query: unknown) {
    const id = requiredUuid(rawId, 'Conversation ID');
    const { before } = parse(MessageCursor, query);
    const rows = await this.repository.messages(actor, id, before);
    if (!rows) throw missing();
    return { items: rows.slice(0, 50).reverse(), has_more: rows.length > 50 };
  }

  async send(actor: string, rawId: unknown, body: unknown) {
    const id = requiredUuid(rawId, 'Conversation ID');
    const { content, client_id } = parse(SendMessage, body);
    const message = await this.repository.send(actor, id, content, client_id);
    if (!message) throw missing();
    return message;
  }

  async hide(actor: string, rawId: unknown) {
    if (!(await this.repository.hide(actor, requiredUuid(rawId, 'Conversation ID')))) throw missing();
  }

  async markRead(actor: string, rawId: unknown, body: unknown) {
    const id = requiredUuid(rawId, 'Conversation ID');
    const { message_id } = parse(ReadMessage, body);
    if (!(await this.repository.markRead(actor, id, message_id))) throw missing();
  }
}
