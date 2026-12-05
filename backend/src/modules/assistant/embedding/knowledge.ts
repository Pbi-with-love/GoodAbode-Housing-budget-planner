import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';

export type KnowledgeChunk = {
  source: string;
  chunk_index: number;
  title: string;
  heading: string | null;
  url: string | null;
  text: string;
};
const MAX_CHARS = 2000; // ~500 tokens at 4 chars/token
const OVERLAP_CHARS = 200; // ~50 tokens

/** Packs paragraphs into windows of at most MAX_CHARS; each window repeats the last ~OVERLAP_CHARS of the previous. */
function windows(body: string): string[] {
  const paras = body.split(/\n{2,}/).flatMap((p) => p.match(new RegExp(`[^]{1,${MAX_CHARS}}`, 'g')) ?? []);
  const out: string[] = [];
  let start = 0;
  while (start < paras.length) {
    let end = start;
    let len = 0;
    while (end < paras.length && len + paras[end]!.length + (end > start ? 2 : 0) <= MAX_CHARS) {
      len += paras[end]!.length + (end > start ? 2 : 0);
      end++;
    }
    out.push(paras.slice(start, end).join('\n\n'));
    if (end >= paras.length) break;
    let next = end;
    for (let size = 0; next > start + 1 && size + paras[next - 1]!.length <= OVERLAP_CHARS; next--) size += paras[next - 1]!.length + 2;
    start = next;
  }
  return out;
}

export function parseFaq(source: string, markdown: string): KnowledgeChunk[] {
  const lines = markdown.replace(/\r\n/g, '\n').split('\n');
  const title = /^# (.+)$/.exec(lines[0] ?? '')?.[1]?.trim();
  if (!title) throw new Error(`${source}: missing "# Title" on the first line`);
  const sourcesAt = lines.findIndex((l) => l.trim() === 'Sources:');
  const urls: string[] = [];
  let at = sourcesAt + 1;
  for (; sourcesAt >= 0 && at < lines.length; at++) {
    const line = lines[at]!.trim();
    if (line.startsWith('- ')) urls.push(line.slice(2).trim());
    else if (line !== '') break;
  }
  if (urls.length === 0) throw new Error(`${source}: needs a "Sources:" line with at least one "- <url>"`);

  // [heading, parent heading, body lines]
  const sections: { heading: string | null; parent: string | null; body: string[] }[] = [{ heading: null, parent: null, body: [] }];
  let parent: string | null = null;
  for (const line of lines.slice(at)) {
    const h = /^(##|###) (.+)$/.exec(line);
    if (!h) sections.at(-1)!.body.push(line);
    else if (h[1] === '##') {
      parent = h[2]!.trim();
      sections.push({ heading: parent, parent: null, body: [] });
    } else sections.push({ heading: h[2]!.trim(), parent, body: [] });
  }

  const chunks: KnowledgeChunk[] = [];
  for (const sec of sections) {
    const body = sec.body.join('\n').trim();
    if (!body) continue;
    const label = sec.heading === null ? '' : `${sec.parent ? `${sec.parent} > ` : ''}${sec.heading}\n`;
    for (const part of windows(body)) {
      chunks.push({
        source, chunk_index: chunks.length, title, heading: sec.heading, url: urls[0]!,
        text: `${title}\n${label}\n${part}`,
      });
    }
  }
  return chunks;
}

/** A missing or empty dir throws: an empty list would make the embedding run delete every FAQ chunk in the shared DB. */
export async function loadFaqDir(dir: string): Promise<KnowledgeChunk[]> {
  const files = (await readdir(dir)).filter((f) => f.endsWith('.md')).sort();
  if (files.length === 0) throw new Error(`${dir} has no .md files`);
  const out: KnowledgeChunk[] = [];
  for (const file of files) {
    try {
      out.push(...parseFaq(`faq/${file}`, await readFile(join(dir, file), 'utf8')));
    } catch (err) {
      console.error(`Skipping FAQ file ${file}:`, err);
    }
  }
  return out;
}
