import { fileURLToPath } from 'node:url';
import { mkdtempSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadFaqDir, parseFaq } from '../../../src/modules/assistant/embedding/knowledge.js';

const dir = fileURLToPath(new URL('../../fixtures/knowledge', import.meta.url));
const head = (title = 'Title') => `# ${title}\n\nSources:\n- https://a.test/1\n- https://a.test/2\n\n`;
const body = (text: string) => text.split('\n\n').slice(1).join('\n\n');

afterEach(() => vi.restoreAllMocks());

describe('parseFaq', () => {
  it('reads title and first source url', () => {
    const chunks = parseFaq('faq/deposit.md', readFileSync(`${dir}/deposit.md`, 'utf8'));
    expect(chunks.length).toBeGreaterThan(0);
    for (const c of chunks) {
      expect(c.title).toBe('Rental deposits');
      expect(c.url).toBe('https://example.test/deposit');
      expect(c.source).toBe('faq/deposit.md');
    }
  });

  it('one chunk per ## section with ### parents carried', () => {
    const chunks = parseFaq('faq/x.md', head() + '## A\n\ntext a\n\n### A1\n\ntext a1\n\n## B\n\ntext b\n');
    expect(chunks.map((c) => c.heading)).toEqual(['A', 'A1', 'B']);
    expect(chunks[1]!.text).toContain('A > A1');
  });

  it('numbers chunks from 0 in order', () => {
    const chunks = parseFaq('faq/x.md', head() + 'intro\n\n## A\n\na\n\n## B\n\nb\n');
    expect(chunks.map((c) => c.chunk_index)).toEqual([0, 1, 2]);
  });

  it('splits a long section with overlap', () => {
    const paras = Array.from({ length: 50 }, (_, i) => `P${String(i).padStart(2, '0')} ` + 'x'.repeat(94));
    const chunks = parseFaq('faq/x.md', head() + '## Long\n\n' + paras.join('\n\n') + '\n');
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(body(c.text).length).toBeLessThanOrEqual(2000);
    for (let i = 1; i < chunks.length; i++) {
      const prev = body(chunks[i - 1]!.text).split('\n\n');
      const cur = body(chunks[i]!.text).split('\n\n');
      expect(cur.some((p) => prev.includes(p))).toBe(true);
    }
  });

  it('keeps intro text before the first ##', () => {
    const chunks = parseFaq('faq/x.md', head() + 'Intro words.\n\n## A\n\na\n');
    expect(chunks[0]!.heading).toBeNull();
    expect(chunks[0]!.text).toContain('Intro words.');
  });

  it('rejects a file without sources', () => {
    expect(() => parseFaq('faq/no-sources.md', readFileSync(`${dir}/no-sources.md`, 'utf8'))).toThrow(/source/i);
  });
});

describe('loadFaqDir', () => {
  it('skips bad files and keeps good ones', async () => {
    const error = vi.spyOn(console, 'error').mockImplementation(() => {});
    const chunks = await loadFaqDir(dir);
    expect(chunks.length).toBeGreaterThan(0);
    expect(new Set(chunks.map((c) => c.source))).toEqual(new Set(['faq/deposit.md']));
    expect(error).toHaveBeenCalledTimes(1);
  });

  it('throws for a missing dir, so the embedding run cannot delete every FAQ chunk', async () => {
    await expect(loadFaqDir('/nonexistent')).rejects.toThrow('ENOENT');
  });

  it('throws for a dir without .md files', async () => {
    await expect(loadFaqDir(mkdtempSync(join(tmpdir(), 'faq-')))).rejects.toThrow(/no \.md files/);
  });
});
