import { fuseRrf } from '../../../src/modules/assistant/retrieval/retrieval.model.js';

const id = (x: { id: string }) => x.id;

describe('fuseRrf', () => {
  it('fuseRrf scores 1/(k+rank) summed over legs', () => {
    const out = fuseRrf([[{ id: 'a' }, { id: 'b' }], [{ id: 'b' }, { id: 'c' }]], id, 60);
    expect(out.map((o) => o.id)).toEqual(['b', 'a', 'c']);
    const s = Object.fromEntries(out.map((o) => [o.id, o.score]));
    expect(s.b).toBeCloseTo(1 / 62 + 1 / 61, 10);
    expect(s.a).toBeCloseTo(1 / 61, 10);
    expect(s.c).toBeCloseTo(1 / 62, 10);
  });

  it('fuseRrf keeps first item data for duplicates', () => {
    const out = fuseRrf([[{ id: 'a', v: 1 }], [{ id: 'a', v: 2 }]], id);
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'a', v: 1 });
  });

  it('fuseRrf empty legs', () => {
    expect(fuseRrf([[], []], id)).toEqual([]);
  });

  it('fuseRrf breaks ties by key asc', () => {
    const out = fuseRrf([[{ k: 'b' }], [{ k: 'a' }]], (x) => x.k);
    expect(out.map((o) => o.k)).toEqual(['a', 'b']);
  });
});
