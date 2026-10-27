import type { User } from '../user/user.model.js';

export interface AuthSession {
  user: User;
  access_token: string;
  token_type: 'Bearer';
  expires_at: string;
}
