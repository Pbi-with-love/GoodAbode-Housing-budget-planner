import { Router } from 'express';
import type { createAuthMiddleware } from '../../../middleware/authenticate.js';
import type { ChatController } from './chat.controller.js';

export function createAssistantRouter(
  controller: ChatController,
  authenticate: ReturnType<typeof createAuthMiddleware>,
): Router {
  const router = Router();

  router.get('/api/assistant/status', controller.status);
  router.post('/api/assistant/chat', authenticate, controller.chat);
  router.get('/api/assistant/conversations', authenticate, controller.list);
  router.get('/api/assistant/conversations/:id', authenticate, controller.get);
  router.patch('/api/assistant/conversations/:id', authenticate, controller.rename);
  router.delete('/api/assistant/conversations/:id', authenticate, controller.remove);

  return router;
}
