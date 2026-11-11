export type Role = 'tenant' | 'landlord' | 'admin';

export interface User {
  id: string;
  name: string;
  email: string;
  role: Role;
  phone: string | null;
  avatar_url: string | null;
  created_at: string;
}

export interface UserCredentials extends User {
  password_hash: string;
}
