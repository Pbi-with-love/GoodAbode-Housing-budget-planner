import type { Request, Response } from 'express';
import type { AuthenticatedRequest } from '../../../middleware/authenticate.js';
import { requiredUuid } from '../../../shared/query.js';
import type { ChatService } from './chat.service.js';
import { openSse } from './sse.js';

const id = (req: Request) => requiredUuid(req.params.id, 'Conversation ID');

export class ChatController {
  constructor(private readonly service: ChatService) {}

  status = (_req: Request, res: Response): void => {
    res.status(200).json({ chat: this.service.enabled });
  };

  chat = async (req: Request, res: Response): Promise<void> => {
    if (!this.service.enabled) {
      // AppError has no 503 factory, so write the same { error, code } shape by hand.
      res.status(503).json({ error: 'The assistant is not available right now.', code: 'assistant_unavailable' });
      return;
    }
    const { user } = req as AuthenticatedRequest;
    const turn = await this.service.prepare(user, req.body);
    const sse = openSse(res);
    const abort = new AbortController();
    res.on('close', () => {
      if (!res.writableEnded) abort.abort();
    });
    try {
      await this.service.run(turn, sse.send, abort.signal);
    } finally {
      sse.close();
      res.end();
    }
  };

  list = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    res.status(200).json(await this.service.list(user.id, req.query));
  };

  get = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    res.status(200).json(await this.service.get(user.id, id(req)));
  };

  rename = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    res.status(200).json(await this.service.rename(user.id, id(req), req.body));
  };

  remove = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    await this.service.delete(user.id, id(req));
    res.status(204).send();
  };
}
