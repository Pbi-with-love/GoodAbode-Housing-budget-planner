import type postgres from 'postgres';
import { RetrievalRepository } from '../../../src/modules/assistant/retrieval/retrieval.repository.js';

function makeRepo(rows: object[] = []) {
  const calls: { text: string; values: unknown[] }[] = [];
  const sql: any = Object.assign(
    (strings: TemplateStringsArray | object, ...values: unknown[]) => {
      if (!Array.isArray(strings) || !('raw' in strings)) return { __set: strings };
      calls.push({ text: (strings as TemplateStringsArray).join('?').replace(/\s+/g, ' '), values });
      return Promise.resolve(rows);
    },
    { array: (v: unknown[]) => v },
  );
  return { repo: new RetrievalRepository(sql as unknown as postgres.Sql), calls };
}
const all = (calls: { text: string; values: unknown[] }[]) => ({
  text: calls.map((c) => c.text).join(' '),
  values: calls.flatMap((c) => c.values),
});
const vec = Array.from({ length: 1536 }, (_, i) => i / 1536);

describe('RetrievalRepository', () => {
  it('listing legs only return published listings', async () => {
    for (const run of [
      (r: RetrievalRepository) => r.listingText('q', {}, 50),
      (r: RetrievalRepository) => r.listingVector(vec, 'm1', {}, 50),
    ]) {
      const { repo, calls } = makeRepo();
      await run(repo);
      const { text } = all(calls);
      expect(text).toContain('JOIN housing_options h ON h.id = c.listing_id');
      expect(text).toContain("h.status = 'published'");
    }
  });

  it('listing legs apply hard filters as bound params', async () => {
    const { repo, calls } = makeRepo();
    await repo.listingText('q', { max_rent: 700, amenities: ['sauna'] }, 50);
    const { text, values } = all(calls);
    expect(values).toContain(700);
    expect(values).toContainEqual(['sauna']);
    expect(text).not.toContain('700');
    expect(text).not.toContain('sauna');
  });

  it('vector legs filter by model and embedded rows, order by cosine distance, limit n', async () => {
    const { repo, calls } = makeRepo();
    await repo.listingVector(vec, 'm1', {}, 50);
    const { text, values } = all(calls);
    expect(text).toContain('c.model =');
    expect(text).toContain('<=>');
    expect(text).toContain('LIMIT');
    expect(values).toContain('m1');
    expect(values).toContain(50);
    const json = values.find((v) => typeof v === 'string' && v.startsWith('['));
    expect(JSON.parse(json as string)).toHaveLength(1536);
  });

  it('text legs use OR tsquery and ts_rank_cd', async () => {
    const { repo, calls } = makeRepo();
    await repo.knowledgeText('quiet balcony', 50);
    const { text, values } = all(calls);
    expect(text).toContain('plainto_tsquery');
    expect(text).toContain("'&', '|'");
    expect(text).toContain('ts_rank_cd');
    expect(values).toContain('quiet balcony');
  });

  it('knowledge rows map to KnowledgeHit fields', async () => {
    const { repo } = makeRepo([{ id: 'k1', title: 'FAQ', heading: null, url: 'https://x', content: 'c' }]);
    const [hit] = await repo.knowledgeText('q', 50);
    expect(hit).toMatchObject({ chunk_id: 'k1', title: 'FAQ', heading: null, url: 'https://x', content: 'c' });
  });

  it('listing rows map title from h.name', async () => {
    const { repo } = makeRepo([{ listing_id: 'h1', name: 'Studio', content: 'c' }]);
    const [hit] = await repo.listingText('q', {}, 50);
    expect(hit).toEqual({ listing_id: 'h1', title: 'Studio', content: 'c' });
  });
});
