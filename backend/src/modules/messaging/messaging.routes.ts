import { Router, type RequestHandler, type Request, type ErrorRequestHandler } from 'express';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { AppError } from '../../shared/errors.js';
import type { MessagingService } from './messaging.service.js';

export function createMessagingRouter(service: MessagingService, authenticate: RequestHandler): Router {
  const router = Router();
  router.use('/api/messages', authenticate);
  router.get('/api/messages/unread-count', async (req: Request, res) => {
    res.json(await service.unreadCount((req as AuthenticatedRequest).user.id));
  });
  router.get('/api/messages/conversations', async (req: Request, res) => {
    res.json(await service.list((req as AuthenticatedRequest).user.id, req.query));
  });
  router.post('/api/messages/conversations', async (req: Request, res) => {
    res.status(201).json(await service.start((req as AuthenticatedRequest).user, req.body));
  });
  router.delete('/api/messages/conversations/:id', async (req: Request, res) => {
    await service.hide((req as AuthenticatedRequest).user.id, req.params.id);
    res.status(204).send();
  });
  router.get('/api/messages/conversations/:id', async (req: Request, res) => {
    res.json(await service.get((req as AuthenticatedRequest).user.id, req.params.id));
  });
  router.get('/api/messages/conversations/:id/messages', async (req: Request, res) => {
    res.json(await service.messages((req as AuthenticatedRequest).user.id, req.params.id, req.query));
  });
  router.post('/api/messages/conversations/:id/messages', async (req: Request, res) => {
    res.status(201).json(await service.send((req as AuthenticatedRequest).user.id, req.params.id, req.body));
  });
  router.post('/api/messages/conversations/:id/read', async (req: Request, res) => {
    await service.markRead((req as AuthenticatedRequest).user.id, req.params.id, req.body);
    res.status(204).send();
  });
  const unavailable: ErrorRequestHandler = (error: unknown, _req, _res, next) => {
    if (typeof error === 'object' && error !== null && 'code' in error && (error.code === '42P01' || error.code === '42703')) {
      return next(AppError.unavailable('Messaging is temporarily unavailable.', 'messaging_unavailable'));
    }
    next(error);
  };
  router.use('/api/messages', unavailable);
  return router;
}
