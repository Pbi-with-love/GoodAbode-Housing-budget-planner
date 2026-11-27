import { AppError } from '../../../shared/errors.js';
import { closestQuery, mapFilterListingsArgs } from '../chat/listing-search-args.js';
import type { JsonCall } from '../llm/chat-model.js';
import type { RetrievalHit } from '../retrieval/retrieval.model.js';
import type { RetrievalService } from '../retrieval/retrieval.service.js';
import type { HousingService } from '../../housing/housing.service.js';
import { recommend } from '../../housing/housing.recommendation.js';
import { total } from '../../housing/housing.model.js';
import { DEFAULT_NEARBY_M } from '../../places/places.model.js';
import type { DestinationService } from '../../destination/destination.service.js';
import type { BudgetService } from '../../budget/budget.service.js';
import { QUICK_FIELDS, QUICK_LIMIT, QUICK_TIMEOUT_MS, PARSE_NAME, RERANK_NAME, QuickMatchBody, buildParseSchema, RERANK_SCHEMA, cleanWhy, isPermutation, type QuickMatchResult, type QuickMatchItem } from './quick-match.model.js';
import { PARSE_PROMPT, RERANK_PROMPT } from './quick-match.prompt.js';

const NUMERIC_DATE = /\b\d{4}-\d{2}(-\d{2})?\b|\b\d{1,2}[./]\d{1,2}\b/;
const DATE_WORDS = /\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\b|\b(asap|now|today|tomorrow|next (week|month))\b/i;

export class QuickMatchUnavailable extends Error {}
export type QuickMatchDeps = {
  json: JsonCall | null;
  housing: Pick<HousingService, 'search' | 'getMany'>;
  destinations: Pick<DestinationService, 'list' | 'estimates'>;
  budget: Pick<BudgetService, 'amountFor'>;
  amenityKeys: () => Promise<string[]>;
  retrieval?: Pick<RetrievalService, 'search'> | null;
};
export class QuickMatchService {
  constructor(private readonly deps: QuickMatchDeps) {}
  async match(body: unknown, user?: { id: string }): Promise<QuickMatchResult> {
    const parsed = QuickMatchBody.safeParse(body);
    if (!parsed.success) throw AppError.badRequest(parsed.error.issues[0]?.message ?? 'Invalid request.');
    const amenityKeys = await this.deps.amenityKeys();
    const destinations = this.deps.destinations.list();
    const destinationIds = destinations.map(d => d.id);
    let raw: Record<string, unknown>;
    if (parsed.data.text !== undefined) {
      if (!this.deps.json) throw new QuickMatchUnavailable();
      try {
        const value = await this.deps.json({ name: PARSE_NAME, system: PARSE_PROMPT, user: parsed.data.text, schema: buildParseSchema({ amenityKeys, destinationIds }), signal: AbortSignal.timeout(QUICK_TIMEOUT_MS) });
        if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('invalid parse result');
        raw = { ...value };
      } catch { throw new QuickMatchUnavailable(); }
      const text = parsed.data.text.toLowerCase();
      if (!NUMERIC_DATE.test(text) && !DATE_WORDS.test(text)) delete raw.available_by;
      if (typeof raw.city !== 'string' || !text.includes(raw.city.trim().toLowerCase())) delete raw.city;
    } else raw = parsed.data.filters!;
    const dropped: QuickMatchResult['dropped'] = [];
    const wishes: string[] = [];
    const w = raw.wishes;
    if (w !== undefined) {
      const seen = new Set<string>();
      for (const item of Array.isArray(w) ? w : [w]) {
        const v = typeof item === 'string' ? item.trim().toLowerCase() : '';
        if (!v || v.length > 60 || seen.has(v) || wishes.length >= 5) { dropped.push({ field: 'wishes', value: item, reason: 'invalid wish' }); continue; }
        wishes.push(v); seen.add(v);
      }
    }
    const supported: Record<string, unknown> = {};
    for (const [k,v] of Object.entries(raw)) {
      if (k === 'wishes') continue;
      if ((QUICK_FIELDS as readonly string[]).includes(k)) supported[k] = v;
      else dropped.push({ field: k, value: v, reason: 'not supported' });
    }
    const mapped = mapFilterListingsArgs(supported, { amenityKeys, destinationIds, hasBudget: false });
    dropped.push(...mapped.dropped);
    const query: Record<string, string> = { ...mapped.query, page: '1', page_size: '100' };
    const scoringBudget = query.max_total !== undefined ? Number(query.max_total) : user ? await this.deps.budget.amountFor(user.id) : undefined;
    const prefs = { near: query.near ? query.near.split(',') as ('transport'|'grocery'|'hospital'|'kindergarten')[] : [], max_nearby_m: Number(query.max_nearby_m ?? DEFAULT_NEARBY_M), ...(scoringBudget === undefined ? {} : { budget: scoringBudget }) };
    const page = await this.deps.housing.search(query);
    const score = (option: (typeof page.items)[number]): QuickMatchItem => ({
      ...option,
      recommendation: recommend(option, option.nearby ?? [], prefs),
      why: null,
    });
    let items = page.total === 0 ? [] : page.items.map(score);
    // shortcut: copy of HousingService.recommend's sort; keep in sync (test "same order as recommend" guards it).
    items.sort((a,b) => b.recommendation.score - a.recommendation.score || total(a) - total(b) || a.id.localeCompare(b.id));
    items = items.slice(0, QUICK_LIMIT);
    let ai = false;
    if (this.deps.json && wishes.length && items.length >= 2) {
      try {
        const byPrice = [...items].sort((a, b) => total(a) - total(b));
        const priceRanks = new Map(byPrice.map((item, index) => [item.id, index + 1]));
        const listings = items.map(i => ({
          id: i.id,
          title: i.name,
          housing_type: i.housing_type,
          city: i.location.city,
          amenities: i.amenities.map(a => a.name),
          untrusted_text: i.description ?? '',
          price_rank: priceRanks.get(i.id)!,
        }));
        const result = await this.deps.json({ name: RERANK_NAME, system: RERANK_PROMPT, user: JSON.stringify({ wishes, listings }), schema: RERANK_SCHEMA, signal: AbortSignal.timeout(QUICK_TIMEOUT_MS) }) as any;
        if (!result || !Array.isArray(result.order) || result.order.some((x: any) => !x || typeof x.id !== 'string') || !isPermutation(result.order.map((x: any) => x.id), items.map(i => i.id))) throw new Error('invalid rerank');
        const byId = new Map(items.map(i => [i.id, i]));
        items = result.order.map((x: any) => ({ ...byId.get(x.id)!, why: cleanWhy(x.why) })); ai = true;
      } catch (e) { console.error('Quick match rerank failed:', e); }
    }
    const filters: Record<string, string | string[]> = {};
    for (const [k,v] of Object.entries(query)) if (k !== 'page' && k !== 'page_size') filters[k] = v;
    const result = { filters: { ...filters, wishes }, dropped, preferences: prefs, items, total: page.total, ai };
    const { retrieval } = this.deps;
    if (page.total !== 0 || !retrieval) return result;

    const { question, filters: closestFilters, relaxed, price_cap_raised_pct, destination } =
      closestQuery(query, destinations);
    let hits: RetrievalHit[];
    try {
      hits = await retrieval.search({ question, filters: closestFilters, limit: 3, sources: ['listing'] });
    } catch {
      return result;
    }
    const ids = hits.flatMap(hit => hit.source === 'listing' ? [hit.listing_id] : []);
    const options = ids.length ? await this.deps.housing.getMany(ids) : [];
    return {
      ...result,
      closest: {
        relaxed,
        price_cap_raised_pct,
        items: options.map(option => {
          const commute = destination && this.deps.destinations.estimates(option.location, destination)[0];
          return { ...score(option), ...(commute && { commute }) };
        }),
      },
    };
  }
}
