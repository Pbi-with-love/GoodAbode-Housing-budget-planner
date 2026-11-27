import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { ChatController } from '../../../src/modules/assistant/chat/chat.controller.js';
import { createAssistantRouter } from '../../../src/modules/assistant/chat/assistant.routes.js';

const ID = '11111111-1111-4111-8111-111111111111';
const conv = { id: ID, title: 't', created_at: 'a', updated_at: 'b' };

function setup(enabled = true) {
  const authenticate = vi.fn(async (token: string) => {
    if (token === 'good') return { id: 'u1', name: 'n', email: 'e', role: 'tenant', created_at: new Date().toISOString() };
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const service = {
    enabled,
    prepare: vi.fn().mockResolvedValue({ id: 'turn' }),
    run: vi.fn(async (_turn: unknown, send: (e: string, d: object) => void) => {
      send('conversation', { conversation_id: ID });
      send('delta', { text: 'Hi' });
      send('done', { message_id: 'm1' });
    }),
    list: vi.fn().mockResolvedValue({ items: [conv], page: 2, page_size: 20, total: 21 }),
    get: vi.fn().mockResolvedValue({ ...conv, messages: [] }),
    rename: vi.fn().mockResolvedValue(conv),
    delete: vi.fn().mockResolvedValue(undefined),
  };
  const app = express();
  app.use(express.json());
  app.use(createAssistantRouter(new ChatController(service as never), createAuthMiddleware({ authenticate } as never)));
  app.use(errorHandler);
  return { app, service, authenticate };
}
const auth = { Authorization: 'Bearer good' };
const asText = (res: any, cb: (e: Error | null, b: string) => void) => {
  let d = '';
  res.setEncoding('utf8');
  res.on('data', (c: string) => (d += c));
  res.on('end', () => cb(null, d));
};

describe('assistant routes', () => {
  it('all routes need login', async () => {
    const { app } = setup();
    const codes = await Promise.all([
      request(app).post('/api/assistant/chat').send({ message: 'hi' }),
      request(app).get('/api/assistant/conversations'),
      request(app).get(`/api/assistant/conversations/${ID}`),
      request(app).patch(`/api/assistant/conversations/${ID}`).send({ title: 'x' }),
      request(app).delete(`/api/assistant/conversations/${ID}`),
    ]);
    expect(codes.map((r) => r.status)).toEqual([401, 401, 401, 401, 401]);
  });

  it('status needs no auth and returns the controller body', async () => {
    const { app, authenticate } = setup(false);
    const res = await request(app).get('/api/assistant/status');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ chat: false });
    expect(authenticate).not.toHaveBeenCalled();
  });

  it('chat streams events', async () => {
    const { app } = setup();
    const res = await request(app).post('/api/assistant/chat').set(auth).send({ message: 'hi' })
      .buffer(true).parse(asText as never);
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toContain('text/event-stream');
    expect(res.headers['x-accel-buffering']).toBe('no');
    const body = res.body as string;
    const at = ['event: conversation', 'event: delta', 'event: done'].map((s) => body.indexOf(s));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
    expect(body).toContain('data: {"text":"Hi"}');
  });

  it('chat validation errors are JSON', async () => {
    const { app, service } = setup();
    service.prepare.mockRejectedValue(AppError.badRequest('Message is required.'));
    const res = await request(app).post('/api/assistant/chat').set(auth).send({});
    expect(res.status).toBe(400);
    expect(res.headers['content-type']).toContain('application/json');
    expect(res.body).toEqual({ error: 'Message is required.', code: 'bad_request' });
    expect(service.run).not.toHaveBeenCalled();
  });

  it('chat is 503 when disabled', async () => {
    const { app, service } = setup(false);
    const res = await request(app).post('/api/assistant/chat').set(auth).send({ message: 'hi' });
    expect(res.status).toBe(503);
    expect(res.body).toMatchObject({ code: 'assistant_unavailable' });
    expect(service.prepare).not.toHaveBeenCalled();
  });

  it('conversation routes pass the user and params', async () => {
    const { app, service } = setup();
    const list = await request(app).get('/api/assistant/conversations?page=2').set(auth);
    expect(list.status).toBe(200);
    expect(service.list).toHaveBeenCalledWith('u1', expect.objectContaining({ page: '2' }));
    const get = await request(app).get(`/api/assistant/conversations/${ID}`).set(auth);
    expect(get.status).toBe(200);
    expect(service.get).toHaveBeenCalledWith('u1', ID);
    const patch = await request(app).patch(`/api/assistant/conversations/${ID}`).set(auth).send({ title: 'New' });
    expect(patch.status).toBe(200);
    expect(service.rename).toHaveBeenCalledWith('u1', ID, { title: 'New' });
    const del = await request(app).delete(`/api/assistant/conversations/${ID}`).set(auth);
    expect(del.status).toBe(204);
    expect(service.delete).toHaveBeenCalledWith('u1', ID);
    const bad = await request(app).delete('/api/assistant/conversations/nope').set(auth);
    expect(bad.status).toBe(400);
  });
});
