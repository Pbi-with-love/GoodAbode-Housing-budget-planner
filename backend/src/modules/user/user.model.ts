import { variantKey, type StorageDriver } from '../media/index.js';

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

export type UserRow = Omit<User, 'avatar_url'> & { avatar_key: string | null };

export function avatarUrl(storage: Pick<StorageDriver, 'publicUrl'>, key: string | null): string | null {
  return key === null ? null : storage.publicUrl(variantKey(key, 'thumb'));
}

export function toUser<T extends UserRow>(
  row: T,
  storage: Pick<StorageDriver, 'publicUrl'>,
): Omit<T, 'avatar_key'> & { avatar_url: string | null } {
  const { avatar_key, ...rest } = row;
  return { ...rest, avatar_url: avatarUrl(storage, avatar_key) };
}
