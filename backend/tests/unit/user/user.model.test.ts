import { avatarUrl, toUser } from '../../../src/modules/user/user.model.js';

const storage = { publicUrl: (k: string) => 'https://m.test/' + k };

describe('user.model avatar helpers', () => {
  it('avatarUrl is null without a key and the thumb url with one', () => {
    expect(avatarUrl(storage, null)).toBeNull();
    expect(avatarUrl(storage, 'avatars/u1/a')).toBe('https://m.test/avatars/u1/a-thumb.webp');
  });

  it('toUser swaps avatar_key for avatar_url and keeps other keys', () => {
    const result = toUser(
      { id: 'u1', name: 'J', email: 'j@x.y', role: 'tenant' as const, phone: null, created_at: 'x', avatar_key: 'avatars/u1/a', password_hash: 'h' },
      storage,
    );
    expect(result.avatar_url).toBe('https://m.test/avatars/u1/a-thumb.webp');
    expect(result.password_hash).toBe('h');
    expect('avatar_key' in result).toBe(false);
  });
});
