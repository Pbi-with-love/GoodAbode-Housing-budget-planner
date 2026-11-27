import type { CitedSource, SourceKind } from './chat.model.js';

const NOTE = '\n\nSome details were removed because I could not verify them against our data.';
const NUM = String.raw`\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d+)?|\d+(?:[.,]\d+)?`;
const UNIT_AFTER = String.raw`(?:€|eur|euros?|km|kilomet(?:re|er)s?|met(?:re|er)s?|m|mins?|minutes?)(?!\p{L})`;
const TAGGED = new RegExp(String.raw`(?:[€]\s?(${NUM}))|(?:(${NUM})\s?${UNIT_AFTER})`, 'giu');
const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/gi;

function toNumber(s: string): number {
  if (/^\d{1,3}(?:[ ,]\d{3})+(?:[.,]\d+)?$/.test(s)) {
    const m = /^(\d{1,3}(?:[ ,]\d{3})+)(?:[.,](\d+))?$/.exec(s)!;
    return Number(m[1]!.replace(/[ ,]/g, '') + (m[2] ? '.' + m[2] : ''));
  }
  return Number(s.replace(',', '.'));
}

/** Numerals in free text (unit or not), with thousands separators and decimal commas parsed. */
export function textNumbers(text: string): number[] {
  return [...text.matchAll(new RegExp(NUM, 'g'))].map((m) => toNumber(m[0]));
}

/** Every finite number inside objects and arrays (strings are ignored). */
export function numbersIn(value: unknown): number[] {
  if (typeof value === 'number') return Number.isFinite(value) ? [value] : [];
  if (Array.isArray(value)) return value.flatMap(numbersIn);
  if (value && typeof value === 'object') return Object.values(value).flatMap(numbersIn);
  return [];
}

export class SourceTable {
  private readonly items: CitedSource[] = [];

  ref(kind: SourceKind, id: string, title: string, url?: string): number {
    const found = this.items.find(
      (s) => s.kind === kind && (s.id === id || (kind === 'knowledge' && url != null && s.url === url && s.title === title)),
    );
    if (found) return found.n;
    this.items.push({ n: this.items.length + 1, kind, id, title, url: url ?? null });
    return this.items.length;
  }

  has(n: number): boolean {
    return n >= 1 && n <= this.items.length;
  }

  cited(text: string): CitedSource[] {
    const used = new Set([...text.matchAll(/\[(\d+)\]/g)].map((m) => Number(m[1])));
    return this.items.filter((s) => used.has(s.n));
  }
}

/** Streams text one sentence at a time and drops sentences with numbers, ids or citations not in the verified set. */
export class GroundedText {
  dropped = 0;
  private buf = '';

  constructor(
    private readonly verified: { numbers: Set<number>; ids: Set<string> },
    private readonly sources: SourceTable,
  ) {}

  push(delta: string): string {
    this.buf += delta;
    let out = '';
    for (;;) {
      const m = /(?:[.!?](?=\s)|\n)\s*/.exec(this.buf);
      if (!m) break;
      const end = m.index + m[0].length;
      out += this.check(this.buf.slice(0, end));
      this.buf = this.buf.slice(end);
    }
    return out;
  }

  end(): string {
    const out = this.check(this.buf) + (this.dropped > 0 ? NOTE : '');
    this.buf = '';
    return out;
  }

  private check(s: string): string {
    if (s === '') return '';
    if (/^\s*(?:\*\*)?sources?\s*:/i.test(s)) return '';
    if (this.ok(s)) return s;
    this.dropped++;
    return '';
  }

  private ok(s: string): boolean {
    for (const m of s.matchAll(TAGGED)) if (!this.verified.numbers.has(toNumber((m[1] ?? m[2])!))) return false;
    for (const m of s.matchAll(UUID)) if (!this.verified.ids.has(m[0])) return false;
    for (const m of s.matchAll(/\[(\d+)\]/g)) if (!this.sources.has(Number(m[1]))) return false;
    return true;
  }
}
