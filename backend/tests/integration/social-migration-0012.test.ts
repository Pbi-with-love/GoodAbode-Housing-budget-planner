import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import postgres from 'postgres';

const url = process.env.SOCIAL_TEST_DATABASE_URL;
describe.skipIf(!url)('migration 0012 on a database at 0011 with likes', () => {
  const schema = `social_0012_${randomUUID().replaceAll('-', '')}`;
  const sql = postgres(url ?? 'postgres://unused', { max: 1, connection: { search_path: schema }, onnotice: () => {} });
  const apply = async (name: string) => { await sql.unsafe(await readFile(new URL(`../../migrations/${name}.sql`, import.meta.url), 'utf8')); };
  const users = [randomUUID(), randomUUID()];

  beforeAll(async () => {
    await sql.unsafe(`CREATE SCHEMA ${schema}`);
    await sql`CREATE TABLE users (id uuid PRIMARY KEY, name text NOT NULL, role text NOT NULL DEFAULT 'user')`;
    await apply('0010_social_media'); await apply('0011_social_interactions');
    for (const id of users) await sql`INSERT INTO users (id, name) VALUES (${id}, 'User')`;
  });
  afterAll(async () => { await sql.unsafe(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await sql.end(); });

  it('turns likes into like reactions, drops post_likes and is safe to run twice', async () => {
    const [p] = await sql`INSERT INTO posts (author_id, body) VALUES (${users[0]!}, 'Post') RETURNING id`;
    for (const id of users) await sql`INSERT INTO post_likes (post_id, user_id, created_at) VALUES (${p!.id}, ${id}, '2026-01-02T03:04:05Z')`;
    const rows = () => sql`SELECT user_id, reaction, created_at FROM post_reactions WHERE post_id = ${p!.id} ORDER BY user_id`;
    const expected = [...users].sort().map(user_id => ({ user_id, reaction: 'like', created_at: new Date('2026-01-02T03:04:05Z') }));

    await apply('0012_post_reactions');
    expect([...await rows()]).toEqual(expected);
    await apply('0012_post_reactions');
    expect([...await rows()]).toEqual(expected);

    const [t] = await sql`SELECT to_regclass('post_likes') AS likes`;
    expect(t!.likes).toBeNull();
    const [rls] = await sql`SELECT relrowsecurity FROM pg_class WHERE oid = 'post_reactions'::regclass`;
    expect(rls!.relrowsecurity).toBe(true);
  });
});
