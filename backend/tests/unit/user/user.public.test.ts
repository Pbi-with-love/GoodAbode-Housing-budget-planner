import type postgres from 'postgres';
import { UserRepository } from '../../../src/modules/user/user.repository.js';
import { UserService } from '../../../src/modules/user/user.service.js';
import { MyListingsQuery } from '../../../src/modules/user/user.schema.js';

type SqlMock = ReturnType<typeof vi.fn>;
const fakeSql = (result: unknown) => vi.fn().mockResolvedValue(result) as unknown as postgres.Sql;
const text = (sql: postgres.Sql) =>
  ((sql as unknown as SqlMock).mock.calls[0]![0] as string[]).join('?').replace(/\s+/g, ' ');
const values = (sql: postgres.Sql) => (sql as unknown as SqlMock).mock.calls[0]!.slice(1);
const storage = { publicUrl: (k: string) => 'https://m.test/' + k } as any;

describe('UserRepository.getPublic', () => {
  it('getPublic selects public columns and the published count', async () => {
    const sql = fakeSql([{ id: 'u1', name: 'Aino', avatar_key: 'avatars/u1/a', listing_count: 2 }]);
    const out = await new UserRepository(sql, storage).getPublic('u1');
    expect(out).toEqual({ id: 'u1', name: 'Aino', avatar_url: 'https://m.test/avatars/u1/a-thumb.webp', listing_count: 2 });
    expect(text(sql)).toContain("status = 'published'");
    expect(text(sql)).not.toMatch(/\b(email|phone|password_hash|role)\b/);
    expect(values(sql)).toEqual(['u1']);
  });

  it('getPublic gives avatar_url null without a key', async () => {
    const sql = fakeSql([{ id: 'u1', name: 'Aino', avatar_key: null, listing_count: 0 }]);
    expect((await new UserRepository(sql, storage).getPublic('u1'))!.avatar_url).toBeNull();
  });

  it('getPublic returns undefined on a miss', async () => {
    expect(await new UserRepository(fakeSql([]), storage).getPublic('u1')).toBeUndefined();
  });
});

describe('MyListingsQuery', () => {
  it('defaults', () => expect(MyListingsQuery.parse({})).toEqual({ page: 1, page_size: 20, status: undefined }));
  it('blank status is absent', () => expect(MyListingsQuery.parse({ status: '' }).status).toBeUndefined());
  it('accepts archived', () => expect(MyListingsQuery.parse({ status: 'archived' }).status).toBe('archived'));
  it('rejects unknown status', () => {
    const r = MyListingsQuery.safeParse({ status: 'sold' });
    expect(r.success ? '' : r.error.errors[0]!.message).toBe('Status must be one of draft, published, rented, archived.');
  });
});

const listing = { id: 'h1', rent: 650, utilities: 0, internet: 0, size_m2: 30, owner: null } as any;

function make(opts: { user?: object | undefined; amount?: number } = {}) {
  const users = { getPublic: vi.fn().mockResolvedValue('user' in opts ? opts.user : { id: 'u1' }) };
  const housing = { listByOwner: vi.fn().mockResolvedValue({ items: [listing], page: 1, page_size: 20, total: 1 }) };
  const budget = { amountFor: vi.fn().mockResolvedValue(opts.amount) };
  return { users, housing, budget, svc: new UserService(users, housing, budget) };
}

describe('UserService', () => {
  it('getPublic on a miss throws user_not_found', async () => {
    const { svc } = make({ user: undefined });
    await expect(svc.getPublic('u1')).rejects.toMatchObject({ statusCode: 404, code: 'user_not_found' });
  });

  it('listingsOf anonymous: published only, no_budget, no budget lookup', async () => {
    const { svc, housing, budget } = make();
    const out = await svc.listingsOf('u1', {}, undefined);
    expect(housing.listByOwner).toHaveBeenCalledWith('u1', { page: 1, page_size: 20, status: 'published' });
    expect(budget.amountFor).not.toHaveBeenCalled();
    expect(out.items[0]!.budget_status).toBe('no_budget');
  });

  it('listingsOf with viewer uses their budget', async () => {
    const { svc, budget } = make({ amount: 2000 });
    const out = await svc.listingsOf('u1', {}, 'v1');
    expect(budget.amountFor).toHaveBeenCalledWith('v1');
    expect(out.items[0]!.budget_status).toBe('within');
  });

  it('listingsOf unknown user rejects without listing', async () => {
    const { svc, housing } = make({ user: undefined });
    await expect(svc.listingsOf('u1', {}, undefined)).rejects.toMatchObject({ code: 'user_not_found' });
    expect(housing.listByOwner).not.toHaveBeenCalled();
  });

  it('listingsOf validates the query first', async () => {
    const { svc, users } = make();
    await expect(svc.listingsOf('u1', { page_size: '101' }, undefined)).rejects.toMatchObject({ statusCode: 400 });
    expect(users.getPublic).not.toHaveBeenCalled();
  });

  it('myListings passes status and uses the caller budget', async () => {
    const { svc, housing, budget, users } = make({ amount: 2000 });
    await svc.myListings('u1', { status: 'draft', page: '2' });
    expect(housing.listByOwner).toHaveBeenCalledWith('u1', { page: 2, page_size: 20, status: 'draft' });
    expect(budget.amountFor).toHaveBeenCalledWith('u1');
    expect(users.getPublic).not.toHaveBeenCalled();
  });

  it('myListings rejects a bad status', async () => {
    const { svc } = make();
    await expect(svc.myListings('u1', { status: 'sold' })).rejects.toMatchObject({ statusCode: 400 });
  });

  it('passes the envelope through past the end', async () => {
    const { svc, housing } = make();
    housing.listByOwner.mockResolvedValue({ items: [], page: 5, page_size: 20, total: 3 });
    expect(await svc.myListings('u1', { page: '5' })).toEqual({ items: [], page: 5, page_size: 20, total: 3 });
  });
});
