import type { Request, Response } from 'express';
import type { AuthService } from './auth.service.js';
import type { AuthenticatedRequest } from '../../middleware/authenticate.js';
import { readFormFile } from '../../middleware/upload.js';

export class AuthController {
  constructor(private readonly authService: AuthService) {}

  register = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as Record<string, unknown> | undefined;
    const session = await this.authService.register(
      body?.name,
      body?.email,
      body?.password,
      body?.role,
    );
    res.status(201).json(session);
  };

  login = async (req: Request, res: Response): Promise<void> => {
    const body = req.body as Record<string, unknown> | undefined;
    const session = await this.authService.login(
      body?.email,
      body?.password,
    );
    res.status(200).json(session);
  };

  logout = async (req: Request, res: Response): Promise<void> => {
    const token = extractBearerToken(req);
    await this.authService.logout(token);
    res.status(204).send();
  };

  getSession = async (req: Request, res: Response): Promise<void> => {
    const user = (req as AuthenticatedRequest).user;
    res.status(200).json(user);
  };

  updateAccount = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const updated = await this.authService.updateAccount(user.id, req.body);
    res.status(200).json(updated);
  };

  changePassword = async (req: Request, res: Response): Promise<void> => {
    await this.authService.changePassword((req as AuthenticatedRequest).user, extractBearerToken(req), req.body);
    res.status(204).send();
  };

  updateAvatar = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const updated = await this.authService.updateAvatar(user.id, await readFormFile(req, 'file'));
    res.status(200).json(updated);
  };

  changeRole = async (req: Request, res: Response): Promise<void> => {
    const { user } = req as AuthenticatedRequest;
    const updated = await this.authService.changeRole(user.id, req.params.id as string, req.body);
    res.status(200).json(updated);
  };
}

function extractBearerToken(req: Request): string {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    return '';
  }
  return header.slice(7);
}
