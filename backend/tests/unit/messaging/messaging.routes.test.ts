import express from 'express';
import request from 'supertest';
import { createAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { AppError } from '../../../src/shared/errors.js';
import { MessagingService } from '../../../src/modules/messaging/messaging.service.js';
import { createMessagingRouter } from '../../../src/modules/messaging/messaging.routes.js';

const A = '11111111-1111-4111-8111-111111111111';
const B = '22222222-2222-4222-8222-222222222222';
const ID = '33333333-3333-4333-8333-333333333333';
const CLIENT = '44444444-4444-4444-8444-444444444444';
const actor = { id: A, name: 'Tenant', email: 'tenant@example.com', role: 'tenant', phone: null, avatar_url: null, created_at: '' };
function setup() {
  const conversation = { id: ID, recipient: { id: B, name: 'Landlord' }, listing_id: null, listing_name: null, last_message: null, updated_at: '', unread_count: 0 };
  const repository = {
    hide: vi.fn().mockResolvedValue(true),
    unreadCount: vi.fn().mockResolvedValue(3),
    recipient: vi.fn().mockResolvedValue({ id: B, name: 'Landlord' }),
    startDetailed: vi.fn().mockResolvedValue({ id: ID, created: true }), get: vi.fn().mockResolvedValue(conversation),
    list: vi.fn().mockResolvedValue({ items: [conversation], total: 1 }),
    messages: vi.fn().mockResolvedValue([]),
    sendDetailed: vi.fn().mockResolvedValue({ message: { id: CLIENT, conversation_id: ID, sender_id: A, content: 'Hello', created_at: '' }, created: true, participants: [A, B] }),
    markRead: vi.fn().mockResolvedValue(true),
  };
  const housing = { getVisible: vi.fn().mockResolvedValue({ id: CLIENT, name: 'Home', owner: { id: B } }) };
  const auth = { authenticate: vi.fn(async (token: string) => {
    if (token !== 'valid') throw AppError.unauthorized('Sign in.');
    return actor;
  }) };
  const app = express(); app.use(express.json());
  app.use(createMessagingRouter(new MessagingService(repository as never, housing as never), createAuthMiddleware(auth as never)));
  app.use(errorHandler);
  return { app, repository, housing };
}
const withToken = (req: request.Test) => req.set('Authorization', 'Bearer valid');
describe('Private messaging API', () => {
  it.each(['get', 'post'] as const)('requires authentication for %s', async method => {
    await request(setup().app)[method]('/api/messages/conversations').expect(401);
  });
  it('lists only using the authenticated actor', async () => {
    const t = setup(); await withToken(request(t.app).get('/api/messages/conversations')).expect(200);
    expect(t.repository.list).toHaveBeenCalledWith(A, 1, 20);
  });
  it('starts a conversation by email and reuses the repository result', async () => {
    const t = setup();
    await withToken(request(t.app).post('/api/messages/conversations')).send({ recipient_email: ' LANDLORD@example.com ' }).expect(201);
    expect(t.repository.recipient).toHaveBeenCalledWith({ email: 'landlord@example.com', id: undefined });
    expect(t.repository.startDetailed).toHaveBeenCalledWith(A, B, undefined, actor.role);
  });
  it('validates that the recipient owns the listing', async () => {
    const t = setup(); t.housing.getVisible.mockResolvedValueOnce({ id: CLIENT, name: 'Home', owner: { id: A } });
    await withToken(request(t.app).post('/api/messages/conversations')).send({ recipient_id: B, listing_id: CLIENT }).expect(400);
    expect(t.repository.startDetailed).not.toHaveBeenCalled();
  });
  it('does not allow contacting yourself', async () => {
    const t = setup(); t.repository.recipient.mockResolvedValueOnce({ id: A, name: 'Tenant' });
    await withToken(request(t.app).post('/api/messages/conversations')).send({ recipient_id: A }).expect(400);
    expect(t.repository.startDetailed).not.toHaveBeenCalled();
  });
  it('returns a useful error for a missing recipient', async () => {
    const t = setup(); t.repository.recipient.mockResolvedValueOnce(undefined);
    const res = await withToken(request(t.app).post('/api/messages/conversations')).send({ recipient_email: 'missing@example.com' }).expect(404);
    expect(res.body.code).toBe('recipient_not_found');
  });
  it('takes the sender from the session and trims messages', async () => {
    const t = setup(); await withToken(request(t.app).post(`/api/messages/conversations/${ID}/messages`)).send({ content: ' Hello ', client_id: CLIENT }).expect(201);
    expect(t.repository.sendDetailed).toHaveBeenCalledWith(A, ID, 'Hello', CLIENT);
  });
  it.each([{ content: ' ', client_id: CLIENT }, { content: 'a'.repeat(2001), client_id: CLIENT }, { content: 'Hello', client_id: 'invalid' }, { content: 'Hello', client_id: CLIENT, sender_id: B }])('rejects invalid or spoofed message input', async body => {
    const t = setup(); await withToken(request(t.app).post(`/api/messages/conversations/${ID}/messages`)).send(body).expect(400);
    expect(t.repository.sendDetailed).not.toHaveBeenCalled();
  });
  it('returns 404 when the repository rejects access', async () => {
    const t = setup(); t.repository.get.mockResolvedValueOnce(undefined); t.repository.messages.mockResolvedValueOnce(undefined); t.repository.sendDetailed.mockResolvedValueOnce(undefined as never); t.repository.markRead.mockResolvedValueOnce(false);
    await withToken(request(t.app).get(`/api/messages/conversations/${ID}`)).expect(404);
    await withToken(request(t.app).get(`/api/messages/conversations/${ID}/messages`)).expect(404);
    await withToken(request(t.app).post(`/api/messages/conversations/${ID}/messages`)).send({ content: 'Hello', client_id: CLIENT }).expect(404);
    await withToken(request(t.app).post(`/api/messages/conversations/${ID}/read`)).send({ message_id: CLIENT }).expect(404);
  });
  it('uses a cursor and returns chronological messages', async () => {
    const t = setup(); t.repository.messages.mockResolvedValueOnce([{ id: 'new' }, { id: 'old' }] as never);
    const res = await withToken(request(t.app).get(`/api/messages/conversations/${ID}/messages?before=${CLIENT}`)).expect(200);
    expect(t.repository.messages).toHaveBeenCalledWith(A, ID, CLIENT);
    expect(res.body).toEqual({ items: [{ id: 'old' }, { id: 'new' }], has_more: false });
  });
  it('gives a safe unavailable response before migration', async () => {
    const t = setup(); t.repository.list.mockRejectedValueOnce({ code: '42P01' });
    const res = await withToken(request(t.app).get('/api/messages/conversations')).expect(503);
    expect(res.body).toEqual({ error: 'Messaging is temporarily unavailable.', code: 'messaging_unavailable' });
  });
});


it('returns unread count for the signed-in actor only', async () => {
  const t = setup();
  await request(t.app).get('/api/messages/unread-count').expect(401);
  const res = await withToken(request(t.app).get('/api/messages/unread-count?user_id=other')).expect(200);
  expect(res.body).toEqual({ count: 3 });
  expect(t.repository.unreadCount).toHaveBeenCalledWith(A);
});


it('hides a conversation for the authenticated participant only', async () => {
  const t = setup();
  await request(t.app).delete(`/api/messages/conversations/${ID}`).expect(401);
  await withToken(request(t.app).delete(`/api/messages/conversations/${ID}?user_id=other`)).expect(204);
  expect(t.repository.hide).toHaveBeenCalledWith(A, ID);
  t.repository.hide.mockResolvedValueOnce(false);
  await withToken(request(t.app).delete(`/api/messages/conversations/${ID}`)).expect(404);
  await withToken(request(t.app).delete('/api/messages/conversations/invalid')).expect(400);
});

describe('listing-only inquiry contract', () => {
  it('resolves the visible listing owner without a recipient in the request', async () => {
    const t = setup();
    await withToken(request(t.app).post('/api/messages/conversations')).send({ listing_id: CLIENT }).expect(201);
    expect(t.housing.getVisible).toHaveBeenCalledWith(CLIENT, actor);
    expect(t.repository.startDetailed).toHaveBeenCalledWith(A, B, expect.objectContaining({ id: CLIENT }), actor.role);
  });
  it('reports a visible listing with no owner', async () => {
    const t = setup(); t.housing.getVisible.mockResolvedValueOnce({ id: CLIENT, name: 'Home', owner: null } as never);
    const res = await withToken(request(t.app).post('/api/messages/conversations')).send({ listing_id: CLIENT }).expect(409);
    expect(res.body.code).toBe('listing_owner_missing');
  });
  it('reports self inquiry and legacy recipient mismatch distinctly', async () => {
    const t = setup(); t.housing.getVisible.mockResolvedValueOnce({ id: CLIENT, name: 'Home', owner: { id: A } });
    const self = await withToken(request(t.app).post('/api/messages/conversations')).send({ listing_id: CLIENT }).expect(400);
    expect(self.body.code).toBe('self_inquiry');
    t.repository.recipient.mockResolvedValueOnce({ id: A, name: 'Tenant' });
    const mismatch = await withToken(request(t.app).post('/api/messages/conversations')).send({ listing_id: CLIENT, recipient_id: A }).expect(400);
    expect(mismatch.body.code).toBe('recipient_mismatch');
  });
});


describe('messaging invalidations', () => {
  it('publishes only committed changes to participant rooms and skips retries', async () => {
    const t = setup();
    const publish = vi.fn();
    const repo = { recipient: t.repository.recipient, startDetailed: vi.fn().mockResolvedValue({ id: ID, created: true }), get: t.repository.get, sendDetailed: vi.fn().mockResolvedValueOnce({ message: { id: CLIENT, conversation_id: ID }, created: true, participants: [A, B] }).mockResolvedValueOnce({ message: { id: CLIENT, conversation_id: ID }, created: false, participants: [A, B] }), hide: vi.fn().mockResolvedValue(true), markRead: vi.fn().mockResolvedValue(true) };
    const service = new MessagingService(repo as never, t.housing as never, publish);
    await service.start(actor as never, { recipient_id: B });
    await service.send(A, ID, { content: 'Hello', client_id: CLIENT });
    await service.send(A, ID, { content: 'Hello', client_id: CLIENT });
    await service.hide(A, ID);
    await service.markRead(A, ID, { message_id: CLIENT });
    expect(publish.mock.calls).toEqual([
      [['user:' + A, 'user:' + B], { resource: 'conversation', action: 'created', id: ID }],
      [['user:' + A, 'user:' + B], { resource: 'message', action: 'created', id: CLIENT, conversation_id: ID }],
      [['user:' + A], { resource: 'conversation', action: 'updated', id: ID }],
      [['user:' + A], { resource: 'conversation', action: 'updated', id: ID }],
    ]);
  });
});
