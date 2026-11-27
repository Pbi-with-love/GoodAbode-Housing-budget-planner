import { GroundedText, SourceTable, numbersIn, textNumbers } from '../../../src/modules/assistant/chat/grounding.js';

const NOTE = '\n\nSome details were removed because I could not verify them against our data.';
const ID = '11111111-1111-1111-1111-111111111111';

function grounded(numbers: number[] = [], ids: string[] = [], sources = new SourceTable()) {
  return new GroundedText({ numbers: new Set(numbers), ids: new Set(ids) }, sources);
}
/** Push the whole text, then end; returns everything emitted. */
function run(g: GroundedText, text: string): string {
  return g.push(text) + g.end();
}

describe('GroundedText', () => {
  it('passes a sentence whose price is verified', () => {
    expect(grounded([650]).push('Rent is €650. ')).toBe('Rent is €650. ');
  });

  it('drops a sentence with an unverified price', () => {
    const g = grounded([650]);
    expect(run(g, 'A is €650. B is €900. ')).toBe('A is €650. ' + NOTE);
    expect(g.dropped).toBe(1);
  });

  it('money unit forms', () => {
    for (const t of ['It is 650 €.', 'It is 650 EUR.', 'It is 650 euros.', 'It is € 650.']) {
      const g = grounded([650]);
      expect(run(g, t)).toBe(t);
      expect(g.dropped).toBe(0);
    }
    const g = grounded([650]);
    expect(run(g, 'It is €651.')).toBe(NOTE);
    expect(g.dropped).toBe(1);
  });

  it('distance and time units', () => {
    const ok = '734 m away, 1.2 km by bike, 12 min by bus.';
    expect(run(grounded([734, 1.2, 12]), ok)).toBe(ok);
    const g = grounded([734, 1.2, 12]);
    run(g, 'It is about 700 m.');
    expect(g.dropped).toBe(1);
  });

  it('does not confuse min with m', () => {
    const g = grounded([12]);
    expect(run(g, '12 min walk.')).toBe('12 min walk.');
    expect(g.dropped).toBe(0);
  });

  it('parses thousands and decimal commas', () => {
    for (const t of ['It is €1 234.', 'It is €1,234.']) expect(run(grounded([1234, 1.5]), t)).toBe(t);
    expect(run(grounded([1234, 1.5]), 'It is 1,5 km.')).toBe('It is 1,5 km.');
  });

  it('bare numbers are not checked', () => {
    expect(run(grounded(), 'It has 2 bedrooms.')).toBe('It has 2 bedrooms.');
  });

  it('unverified uuid drops the sentence', () => {
    expect(run(grounded([], [ID]), `See ${ID}.`)).toBe(`See ${ID}.`);
    const g = grounded([], [ID]);
    run(g, 'See 22222222-2222-2222-2222-222222222222.');
    expect(g.dropped).toBe(1);
  });

  it('unknown citation drops the sentence', () => {
    const sources = new SourceTable();
    sources.ref('listing', 'h1', 'Studio A');
    expect(run(grounded([], [], sources), 'See [1].')).toBe('See [1].');
    const g = grounded([], [], sources);
    expect(run(g, 'See [2].')).toBe(NOTE);
    expect(g.dropped).toBe(1);
  });

  it('holds an unfinished sentence until it completes', () => {
    const g = grounded([650]);
    expect(g.push('Rent is €6')).toBe('');
    expect(g.push('50. ')).toBe('Rent is €650. ');
  });

  it('decimal point is not a boundary', () => {
    const g = grounded([1.2]);
    expect(g.push('1.2 km away. ')).toBe('1.2 km away. ');
    expect(g.dropped).toBe(0);
  });

  it('newline is a boundary', () => {
    const sources = new SourceTable();
    sources.ref('listing', 'h1', 'Studio A');
    const g = grounded([], [], sources);
    expect(g.push('- Studio [1]\n- Flat')).toBe('- Studio [1]\n');
    expect(g.end()).toBe('- Flat');
  });

  it('silently drops a model-written sources line after the answer', () => {
    const sources = new SourceTable();
    sources.ref('listing', 'h1', 'Hervanta Demo Shared Home');
    sources.ref('place', 'p1', 'K-Citymarket Hervanta');
    const g = grounded([], [], sources);
    const out = g.push('Cheapest is Hervanta. [1]\n\n')
      + g.push('Sources: [1] Hervanta Demo Shared Home; [2] K-Citymarket Hervanta.')
      + g.end();
    expect(out).toBe('Cheapest is Hervanta. [1]\n\n');
    expect(g.dropped).toBe(0);
  });

  it.each(['**Sources:** [1] A.', 'sources: [1] A.'])('silently drops %s', (text) => {
    const sources = new SourceTable();
    sources.ref('listing', 'h1', 'A');
    const g = grounded([], [], sources);
    expect(run(g, text)).toBe('');
    expect(g.dropped).toBe(0);
  });

  it.each(['These sources: are estimates.', 'Open sources say rent is fair.'])('keeps %s', (text) => {
    const g = grounded();
    expect(run(g, text)).toBe(text);
    expect(g.dropped).toBe(0);
  });

  it('end without drops adds no note', () => {
    const g = grounded([650]);
    expect(run(g, 'Rent is €650.')).not.toContain('Some details were removed');
  });
});

describe('SourceTable', () => {
  it('dedupes and numbers from 1', () => {
    const t = new SourceTable();
    expect([t.ref('listing', 'h1', 'A'), t.ref('knowledge', 'k1', 'K', 'https://x'), t.ref('listing', 'h1', 'A')]).toEqual([1, 2, 1]);
    expect(t.has(2)).toBe(true);
    expect(t.has(3)).toBe(false);
  });

  it('reuses a knowledge ref for the same document (kind + url + title)', () => {
    const t = new SourceTable();
    expect(t.ref('knowledge', 'c1', 'Kela', '/faq/kela')).toBe(1);
    expect(t.ref('knowledge', 'c2', 'Kela', '/faq/kela')).toBe(1);
    expect(t.ref('knowledge', 'c3', 'Kela', '/faq/other')).toBe(2);
    expect(t.ref('knowledge', 'c4', 'Other title', '/faq/kela')).toBe(3);
    expect(t.cited('[1] [1] [2] [3]').filter((c) => c.title === 'Kela' && c.url === '/faq/kela')).toEqual([
      { n: 1, kind: 'knowledge', id: 'c1', title: 'Kela', url: '/faq/kela' },
    ]);
  });

  it('keeps knowledge hits without url separate by id, and listings/places by id only', () => {
    const t = new SourceTable();
    expect(t.ref('knowledge', 'c1', 'Same')).toBe(1);
    expect(t.ref('knowledge', 'c2', 'Same')).toBe(2);
    expect(t.ref('knowledge', 'c1', 'Same')).toBe(1);
    expect(t.ref('listing', 'h1', 'Same', '/listings/h1')).toBe(3);
    expect(t.ref('listing', 'h2', 'Same', '/listings/h1')).toBe(4);
    expect(t.ref('place', 'p1', 'Same')).toBe(5);
    expect(t.ref('place', 'p2', 'Same')).toBe(6);
  });

  it('cited returns only refs in the text, sorted', () => {
    const t = new SourceTable();
    t.ref('listing', 'h1', 'A');
    t.ref('knowledge', 'k1', 'K', 'https://x');
    t.ref('place', 'osm-node-1', 'P');
    expect(t.cited('x [3] y [1]')).toEqual([
      { n: 1, kind: 'listing', id: 'h1', title: 'A', url: null },
      { n: 3, kind: 'place', id: 'osm-node-1', title: 'P', url: null },
    ]);
  });
});

describe('number helpers', () => {
  it('numbersIn walks nested values', () => {
    expect(numbersIn({ a: 1, b: [{ c: 2.5 }], d: '3' })).toEqual([1, 2.5]);
  });

  it("textNumbers reads the user's numbers", () => {
    expect(textNumbers('under 700 € and 1,5 km')).toEqual([700, 1.5]);
  });
});
