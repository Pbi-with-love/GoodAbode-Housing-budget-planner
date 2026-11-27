import type postgres from 'postgres';
import { EvalRepository } from '../../../src/modules/assistant/retrieval/retrieval-eval.repository.js';

function makeRepo(respond: (text: string) => object[] = () => []) {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray, ...values: unknown[]) => {
      const text = strings.join('?').replace(/\s+/g, ' ');
      calls.push({ text, values });
      return Promise.resolve(respond(text));
    },
    { array: (v: unknown[]) => v },
  );
  return { repo: new EvalRepository(sql as unknown as postgres.Sql), calls };
}

describe('EvalRepository', () => {
  it('never writes', async () => {
    const { repo, calls } = makeRepo(() => [{}]);
    await repo.publishedListingNames();
    await repo.knowledgeKeys();
    await repo.coverage('m1').catch(() => {});
    expect(calls.length).toBeGreaterThan(0);
    for (const c of calls) expect(c.text).not.toMatch(/\b(insert|update|delete|alter|drop|create|truncate)\b/i);
  });

  it('published names only', async () => {
    const { repo, calls } = makeRepo(() => [{ name: 'A' }, { name: 'B' }]);
    expect(await repo.publishedListingNames()).toEqual(['A', 'B']);
    expect(calls[0]!.text).toContain("status = 'published'");
  });

  it('coverage binds the model as a parameter', async () => {
    const { repo, calls } = makeRepo(() => [{}]);
    await repo.coverage('m1').catch(() => {});
    expect(calls.flatMap((c) => c.values)).toContain('m1');
    expect(calls.map((c) => c.text).join(' ')).not.toContain('m1');
  });

  it('coverage maps counts', async () => {
    const { repo } = makeRepo((t) => {
      if (/GROUP BY title/i.test(t)) return [{ title: 'T', chunks: 4 }];
      if (/assistant_knowledge_chunks/.test(t) && /<>/.test(t)) return [{ n: 1 }];
      if (/assistant_knowledge_chunks/.test(t)) return [{ n: 4 }];
      if (/assistant_listing_chunks/.test(t) && /<>/.test(t)) return [{ n: 2 }];
      if (/assistant_listing_chunks/.test(t)) return [{ n: 3 }];
      return [{ n: 5 }];
    });
    const c = await repo.coverage('m1');
    expect(c.knowledge_titles).toEqual([{ title: 'T', chunks: 4 }]);
    expect(c.knowledge_chunks).toBe(4);
    expect(c.knowledge_chunks_other_model).toBe(1);
    expect(c.listing_chunks_other_model).toBe(2);
  });
});
