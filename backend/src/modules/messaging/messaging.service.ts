import type { User } from '../user/user.model.js';
import type { HousingService } from '../housing/housing.service.js';
import { AppError } from '../../shared/errors.js';
import { PageQuery } from '../../shared/pagination.js';
import { requiredUuid } from '../../shared/query.js';
import type { MessagingRepository } from './messaging.repository.js';
import type { SocialPublish } from '../social/events.js';
import { parse, StartConversation, SendMessage, MessageCursor, ReadMessage } from './messaging.schema.js';

const missing = () => AppError.notFound('Conversation was not found.', 'conversation_not_found');

export class MessagingService {
  constructor(private readonly repository: MessagingRepository, private readonly housing: Pick<HousingService, 'getVisible'>, private readonly publish?: SocialPublish) {}

  private notify(...args: Parameters<SocialPublish>) {
    try { this.publish?.(...args); } catch { /* Delivery is best effort after commit. */ }
  }

  async start(actor: User, body: unknown) {
    const input = parse(StartConversation, body);
    const listing = input.listing_id ? await this.housing.getVisible(input.listing_id, actor) : undefined;
    if (listing && !listing.owner) throw AppError.conflict('This listing has no owner.', 'listing_owner_missing');
    const recipient = input.recipient_id || input.recipient_email ? await this.repository.recipient({ id: input.recipient_id, email: input.recipient_email }) : undefined;
    if (listing && (input.recipient_id || input.recipient_email) && recipient?.id !== listing.owner!.id) throw AppError.badRequest('This recipient does not manage the listing.', 'recipient_mismatch');
    if (!listing && !recipient) throw AppError.notFound('No account found for this recipient.', 'recipient_not_found');
    const target = listing?.owner?.id ?? recipient!.id;
    if (target === actor.id) throw AppError.badRequest('Choose another user to message.', listing ? 'self_inquiry' : 'bad_request');
    const { id, created } = await this.repository.startDetailed(actor.id, target, listing, actor.role);
    if (created) this.notify([`user:${actor.id}`, `user:${target}`], { resource: 'conversation', action: 'created', id });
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
    const result = await this.repository.sendDetailed(actor, id, content, client_id);
    if (!result) throw missing();
    if (result.created) this.notify(result.participants.map(user => `user:${user}`), { resource: 'message', action: 'created', id: result.message.id, conversation_id: id });
    return result.message;
  }

  async hide(actor: string, rawId: unknown) {
    const id = requiredUuid(rawId, 'Conversation ID');
    if (!(await this.repository.hide(actor, id))) throw missing();
    this.notify([`user:${actor}`], { resource: 'conversation', action: 'updated', id });
  }

  async markRead(actor: string, rawId: unknown, body: unknown) {
    const id = requiredUuid(rawId, 'Conversation ID');
    const { message_id } = parse(ReadMessage, body);
    if (!(await this.repository.markRead(actor, id, message_id))) throw missing();
    this.notify([`user:${actor}`], { resource: 'conversation', action: 'updated', id });
  }
}
