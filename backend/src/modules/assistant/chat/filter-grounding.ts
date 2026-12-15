import type { DroppedFilter } from '../retrieval/listing-filters.js';
import { textNumbers } from './grounding.js';
import { dropPlaceholders } from './listing-search-args.js';

export const UNGROUNDED = "not in the user's messages";

const NUMBERS = ['min_rent', 'max_rent', 'max_total', 'bedrooms_min', 'min_size_m2', 'max_commute_min', 'max_nearby_m'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const FI_MONTHS = ['tammi', 'helmi', 'maalis', 'huhti', 'touko', 'kesä', 'heinä', 'elo', 'syys', 'loka', 'marras', 'joulu'];
const SYNONYMS: Record<string, Record<string, string[]>> = {
  housing_type: {
    studio: ['studio', 'yksiö'],
    private_apartment: ['private apartment', 'private flat', 'own apartment'],
    shared_apartment: ['shared', 'flatshare', 'room in', 'soluasunto'],
    family_apartment: ['family'],
  },
  near: {
    transport: ['bus', 'tram', 'stop', 'station', 'transport'],
    grocery: ['grocery', 'shop', 'store', 'supermarket', 'kauppa'],
    hospital: ['hospital', 'clinic'],
    kindergarten: ['kindergarten', 'daycare', 'päiväkoti'],
  },
  destination: {
    'tuni-city-centre': ['city centre', 'city center', 'keskusta'],
    'tuni-hervanta': ['hervanta'],
    'tamk-main': ['tamk main', 'main campus'],
    'tamk-mediapolis': ['mediapolis'],
  },
};

const norm = (s: string) => s.toLowerCase().replace(/[-_\s]+/g, ' ');
const has = (text: string, words: string[], plural = true) =>
  new RegExp(`(?<!\\p{L})(?:${words.join('|')})${plural ? 's?' : ''}(?!\\p{L})`, 'u').test(text);

function grounded(field: string, value: unknown, text: string, numbers: Set<number>): boolean {
  if (NUMBERS.includes(field)) return typeof value === 'number' && [...numbers].some((n) => Math.abs(n - value) <= 1); // shortcut: ±1 also grounds small values like bedrooms next to any user number; upgrade if that bites
  if (typeof value !== 'string') return field === 'within_budget' ? has(text, ['budget', 'afford'], false) : false;
  const v = norm(value);
  if (field === 'city') return text.includes(v);
  if (field === 'amenities') return has(text, [v]);
  if (field === 'available_by') {
    const m = /^\d{4}-(\d{2})-\d{2}$/.exec(value);
    const i = m ? Number(m[1]) - 1 : -1;
    const fi = new RegExp(`(?<!\\p{L})${FI_MONTHS[i] ?? '$^'}`, 'u'); // Finnish: stem at word start
    return text.includes(value) || (i >= 0 && (has(text, [MONTHS[i]!, MONTHS[i]!.slice(0, 3)], false) || fi.test(text)));
  }
  const words = SYNONYMS[field]?.[value];
  return !!words && has(text, words.map(norm));
}

/** Drops filter values the user never said; same reference back when nothing is dropped. */
function groundFilters(obj: Record<string, unknown>, text: string, numbers: Set<number>) {
  const dropped: DroppedFilter[] = [];
  const out: Record<string, unknown> = {};
  const cleaned = dropPlaceholders(obj); // placeholders mean "no filter": removed silently, not reported
  for (const [field, value] of Object.entries(cleaned)) {
    const drop = (v: unknown) => dropped.push({ field, value: v, reason: UNGROUNDED });
    if (value === null || value === undefined || !(field in SYNONYMS || field === 'amenities' || field === 'within_budget' || field === 'city' || field === 'available_by' || NUMBERS.includes(field))) out[field] = value;
    else if (Array.isArray(value)) {
      const kept = value.filter((v) => grounded(field, v, text, numbers) || (drop(v), false));
      if (kept.length) out[field] = kept;
    } else if (grounded(field, value, text, numbers)) out[field] = value;
    else drop(value);
  }
  const changed = dropped.length || Object.keys(cleaned).length !== Object.keys(obj).length;
  return { filters: changed ? out : obj, dropped };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

export function groundToolArgs(name: string, args: unknown, userTexts: string[]): { args: unknown; dropped: DroppedFilter[] } {
  const same = { args, dropped: [] as DroppedFilter[] };
  const raw = userTexts.join('\n');
  const text = norm(raw);
  const numbers = new Set(textNumbers(raw));
  if (name === 'filter_listings' && isObj(args)) {
    const g = groundFilters(args, text, numbers);
    return { args: g.filters, dropped: g.dropped };
  }
  if (name === 'search' && isObj(args) && isObj(args.filters)) {
    const g = groundFilters(args.filters, text, numbers);
    return g.dropped.length ? { args: { ...args, filters: g.filters }, dropped: g.dropped } : same;
  }
  return same;
}
