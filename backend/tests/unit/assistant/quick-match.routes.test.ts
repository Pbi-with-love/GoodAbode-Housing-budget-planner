import express from 'express';
import request from 'supertest';
import { AppError } from '../../../src/shared/errors.js';
import { errorHandler } from '../../../src/middleware/error-handler.js';
import { createAuthMiddleware } from '../../../src/middleware/authenticate.js';
import { ChatController } from '../../../src/modules/assistant/chat/chat.controller.js';
import { createAssistantRouter } from '../../../src/modules/assistant/chat/assistant.routes.js';
import { QuickMatchController } from '../../../src/modules/assistant/quick-match/quick-match.controller.js';
import { createQuickMatchRouter } from '../../../src/modules/assistant/quick-match/quick-match.routes.js';
import { QuickMatchUnavailable } from '../../../src/modules/assistant/quick-match/quick-match.service.js';

function setup() {
  const authenticate = vi.fn(async (token: string) => {
    if (token === 'good') return { id: 'u1', name: 'n', email: 'e', role: 'tenant', created_at: new Date().toISOString() };
    throw AppError.unauthorized('Session was not found or has expired.', 'session_invalid');
  });
  const service = { match: vi.fn().mockResolvedValue({ items: [], total: 0, ai: false }) };
  const auth = createAuthMiddleware({ authenticate } as never);
  const app = express();
  app.use(express.json());
  app.use(createAssistantRouter(new ChatController({ enabled: true } as never), auth));
  app.use(createQuickMatchRouter(new QuickMatchController(service as never), auth));
  app.use(errorHandler);
  return { app, service };
}
const url = '/api/assistant/quick-match';

describe('quick match route', () => {
  it('guests can use it', async () => {
    const { app, service } = setup();
    const res = await request(app).post(url).send({ text: 'x' });
    expect(res.status).toBe(200);
    expect(service.match).toHaveBeenCalledWith({ text: 'x' }, undefined);
  });

  it('passes a logged-in user as id only', async () => {
    const { app, service } = setup();
    await request(app).post(url).set('Authorization', 'Bearer good').send({ text: 'x' });
    expect(service.match).toHaveBeenCalledWith({ text: 'x' }, { id: 'u1' });
  });

  it('bad token is 401', async () => {
    const { app, service } = setup();
    const res = await request(app).post(url).set('Authorization', 'Bearer bad').send({ text: 'x' });
    expect(res.status).toBe(401);
    expect(service.match).not.toHaveBeenCalled();
  });

  it('unavailable is 503', async () => {
    const { app, service } = setup();
    service.match.mockRejectedValue(new QuickMatchUnavailable());
    const res = await request(app).post(url).send({ text: 'x' });
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'The assistant is not available right now.', code: 'assistant_unavailable' });
  });

  it('validation is 400 JSON', async () => {
    const { app, service } = setup();
    service.match.mockRejectedValue(AppError.badRequest('Bad.'));
    const res = await request(app).post(url).send({});
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: 'Bad.', code: 'bad_request' });
  });

  it('chat routes still need login', async () => {
    const { app } = setup();
    expect((await request(app).post('/api/assistant/chat').send({ message: 'hi' })).status).toBe(401);
  });
});
