import type postgres from 'postgres';
import { ConversationRepository } from '../../../src/modules/assistant/chat/conversation.repository.js';

function makeRepo(rows: object[] = []) {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray | object, ...values: unknown[]) => {
      if (!Array.isArray(strings) || !('raw' in strings)) return { __set: strings };
      calls.push({ text: (strings as TemplateStringsArray).join('?').replace(/\s+/g, ' '), values });
      return Promise.resolve(rows);
    },
    { array: (v: unknown[]) => v, json: (v: unknown) => v },
  );
  return { repo: new ConversationRepository(sql as unknown as postgres.Sql), calls };
}
const all = (calls: { text: string; values: unknown[] }[]) => ({
  text: calls.map((c) => c.text).join(' '),
  values: calls.flatMap((c) => c.values),
});
const conv = { id: 'c1', title: 't', created_at: new Date('2026-01-01'), updated_at: new Date('2026-01-02') };

describe('ConversationRepository', () => {
  it('conversation queries are scoped to the user', async () => {
    for (const run of [
      (r: ConversationRepository) => r.get('c1', 'u1'),
      (r: ConversationRepository) => r.list('u1', { page: 1, page_size: 20 }),
      (r: ConversationRepository) => r.rename('c1', 'u1', 'new'),
      (r: ConversationRepository) => r.delete('c1', 'u1'),
    ]) {
      const { repo, calls } = makeRepo([conv]);
      await run(repo).catch(() => undefined);
      const { text, values } = all(calls);
      expect(text).toContain('user_id =');
      expect(values).toContain('u1');
    }
  });

  it('list orders by updated_at desc and pages', async () => {
    const { repo, calls } = makeRepo([{ ...conv, total: 1 }]);
    await repo.list('u1', { page: 2, page_size: 20 }).catch(() => undefined);
    const { text, values } = all(calls);
    expect(text).toContain('ORDER BY updated_at DESC');
    expect(values.filter((v) => v === 20)).toHaveLength(2);
  });

  it('rename bumps updated_at', async () => {
    const { repo, calls } = makeRepo([conv]);
    await repo.rename('c1', 'u1', 'new');
    expect(all(calls).text).toContain('updated_at = now()');
  });

  it('addMessage stores jsonb and bumps the conversation', async () => {
    const { repo, calls } = makeRepo([{ id: 'm1', role: 'assistant', content: 'x', cited_sources: [], status: 'complete', created_at: new Date() }]);
    const toolCalls = [{ name: 'search', args: { query: 'x' } }];
    const cited = [{ n: 1, kind: 'listing', id: 'h1', title: 'A', url: null }];
    await repo.addMessage('c1', { role: 'assistant', content: 'x', tool_calls: toolCalls, cited_sources: cited, status: 'complete' } as never);
    const { text, values } = all(calls);
    expect(text).toContain('INSERT INTO assistant_messages');
    expect(text).toContain('UPDATE assistant_conversations');
    expect(values.some((v) => JSON.stringify(v) === JSON.stringify(toolCalls) || v === JSON.stringify(toolCalls))).toBe(true);
    expect(values.some((v) => JSON.stringify(v) === JSON.stringify(cited) || v === JSON.stringify(cited))).toBe(true);
  });

  it('recentMessages returns oldest first', async () => {
    const m = (id: string) => ({ id, role: 'user', content: id, cited_sources: [], status: 'complete', created_at: new Date() });
    const { repo, calls } = makeRepo([m('m3'), m('m2')]);
    const out = await repo.recentMessages('c1', 10);
    expect(out.map((x) => x.id)).toEqual(['m2', 'm3']);
    expect(all(calls).values).toContain(10);
  });

  it('delete reports whether a row went away', async () => {
    expect(await makeRepo([]).repo.delete('c1', 'u1')).toBe(false);
    expect(await makeRepo([{ id: 'c1' }]).repo.delete('c1', 'u1')).toBe(true);
  });
});
