import { AppError } from '../../../shared/errors.js';
import type { BudgetService } from '../../budget/budget.service.js';
import { DestinationService } from '../../destination/destination.service.js';
import type { Commute } from '../../destination/destination.model.js';
import type { FavoritesService } from '../../favorites/favorites.service.js';
import { total, type HousingOption } from '../../housing/housing.model.js';
import { HOUSING_TYPES } from '../../housing/housing.schema.js';
import type { HousingService } from '../../housing/housing.service.js';
import { PLACE_CATEGORIES, distanceMetres, walkingMinutes } from '../../places/places.model.js';
import type { Role } from '../../user/user.model.js';
import { ASSISTANT_PLACE_CATEGORIES, type AssistantNearby, type AssistantPlace, type AssistantPlaces } from '../places/assistant-places.js';
import type { SourceTable } from './grounding.js';
import type { ToolCallLog } from './chat.model.js';
import type { ToolSpec } from '../llm/chat-model.js';
import { mapListingFilters, type DroppedFilter } from '../retrieval/listing-filters.js';
import type { RetrievalHit } from '../retrieval/retrieval.model.js';
import { mapFilterListingsArgs } from './listing-search-args.js';
import type { RetrievalService } from '../retrieval/retrieval.service.js';

const filterProps = {
  city: { type: 'string' },
  housing_type: { type: 'array', items: { type: 'string', enum: [...HOUSING_TYPES] } },
  amenities: { type: 'array', items: { type: 'string' }, description: 'Amenity keys, e.g. sauna.' },
  min_rent: { type: 'number' },
  max_rent: { type: 'number', description: 'Monthly rent in EUR.' },
  max_total: { type: 'number', description: 'Rent plus utilities and internet, EUR.' },
  bedrooms_min: { type: 'integer' },
  min_size_m2: { type: 'number' },
  available_by: { type: 'string', description: 'YYYY-MM-DD' },
};
const DESTINATION_IDS = new DestinationService().list().map((d) => d.id);
const ids = { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 5 };

export const TOOL_DECLARATIONS: ToolSpec[] = [
  {
    type: 'function',
    function: {
      name: 'search',
      description: 'Search listings and app/FAQ documents by meaning and keywords. Use for open questions.',
      parameters: {
        type: 'object',
        properties: {
          query: { type: 'string', minLength: 1, maxLength: 500 },
          sources: { type: 'array', items: { type: 'string', enum: ['listing', 'knowledge'] } },
          filters: { type: 'object', properties: filterProps },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'filter_listings',
      description:
        'List published listings that match exact filters, optionally by commute to a campus or nearby places. ' +
        'Only include filters the user asked for; omit every other field. ' +
        'Never send 0, empty strings or empty lists as placeholders.',
      parameters: {
        type: 'object',
        properties: {
          ...filterProps,
          destination: { type: 'string', enum: DESTINATION_IDS },
          max_commute_min: { type: 'integer', minimum: 1, maximum: 300 },
          near: { type: 'array', items: { type: 'string', enum: [...PLACE_CATEGORIES] } },
          max_nearby_m: { type: 'integer', minimum: 50, maximum: 5000 },
          within_budget: { type: 'boolean' },
          sort: { type: 'string', enum: ['newest', 'price_asc', 'price_desc', 'size_desc', 'commute'] },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'get_listings',
      description: 'Get full details, campus commutes and nearby places for up to 5 listings by id.',
      parameters: { type: 'object', properties: { listing_ids: ids }, required: ['listing_ids'] },
    },
  },
  {
    type: 'function',
    function: {
      name: 'place_distance',
      description: 'Distance from up to 5 listings to a named place (sight, cafe, shop, stop).',
      parameters: {
        type: 'object',
        properties: { place: { type: 'string', minLength: 1, maxLength: 100 }, listing_ids: ids },
        required: ['place', 'listing_ids'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'saved_homes',
      description: "The user's saved listings with budget status.",
      parameters: { type: 'object', properties: {} },
    },
  },
];

export type ToolDeps = {
  retrieval: Pick<RetrievalService, 'search'>;
  housing: Pick<HousingService, 'getMany' | 'getVisible' | 'search'>;
  destinations: Pick<DestinationService, 'list' | 'estimates'>;
  places: Pick<AssistantPlaces, 'nearest' | 'findByName'>;
  favorites: Pick<FavoritesService, 'list'>;
  budget: Pick<BudgetService, 'amountFor'>;
  amenityKeys: () => Promise<string[]>;
};

type Handled = { result: object; dropped?: DroppedFilter[] };
type Obj = Record<string, unknown>;

export function createToolRunner(deps: ToolDeps, user: { id: string; role: Role }, sources: SourceTable) {
  const facts = (o: HousingOption) => ({
    ref: sources.ref('listing', o.id, o.name),
    listing_id: o.id, title: o.name, housing_type: o.housing_type, city: o.location.city, address: o.location.address,
    rent_eur: o.rent, total_eur: total(o), deposit_eur: o.deposit, bedrooms: o.bedrooms, bathrooms: o.bathrooms,
    size_m2: o.size_m2, available_from: o.available_from, amenities: o.amenities.map((a) => a.name),
    untrusted_text: o.description,
  });
  const commuteFacts = (c: Commute) => ({
    campus: c.destination.campus, destination_id: c.destination.id, distance_km: c.distance_km,
    transit_minutes: c.transit_minutes, cycling_minutes: c.cycling_minutes, walking_minutes: c.walking_minutes,
  });
  const nearbyFacts = (n: AssistantNearby) => ({
    ref: sources.ref('place', n.place.id, n.place.name), category: n.category, name: n.place.name,
    distance_m: n.distance_m, walking_minutes: n.walking_minutes,
  });
  const placeRef = (p: AssistantPlace) => sources.ref('place', p.id, p.name);

  const listingIds = (args: Obj): string[] => {
    const v = args.listing_ids;
    if (!Array.isArray(v) || v.length === 0 || v.some((i) => typeof i !== 'string')) {
      throw AppError.badRequest('listing_ids must be a list of 1 to 5 ids');
    }
    if (v.length > 5) throw AppError.badRequest('at most 5 listings');
    return v as string[];
  };
  const visible = async (id: string): Promise<HousingOption | undefined> => {
    try {
      return await deps.housing.getVisible(id, user);
    } catch (e) {
      if (e instanceof AppError) return undefined;
      // Postgres rejects a non-UUID id the model made up; that is a bad id, not an outage.
      if ((e as { code?: string }).code === '22P02' || /invalid input syntax for type uuid/.test(String((e as Error).message))) return undefined;
      throw e;
    }
  };

  const handlers: Record<string, (a: Obj) => Promise<Handled>> = {
    async search(a) {
      if (typeof a.query !== 'string') throw AppError.badRequest('query is required');
      const { filters, dropped } = mapListingFilters(a.filters, await deps.amenityKeys());
      const hits = await deps.retrieval.search({
        question: a.query, filters, limit: 8, ...(Array.isArray(a.sources) && { sources: a.sources as ('listing' | 'knowledge')[] }),
      });
      const options = new Map(
        (await deps.housing.getMany(hits.flatMap((h) => (h.source === 'listing' ? [h.listing_id] : [])))).map((o) => [o.id, o]),
      );
      const results = hits.flatMap((h): object[] => {
        if (h.source === 'knowledge') {
          return [{ ref: sources.ref('knowledge', h.chunk_id, h.title, h.url ?? undefined), kind: 'faq', title: h.title, heading: h.heading, url: h.url, untrusted_text: h.content }];
        }
        const o = options.get(h.listing_id);
        return o ? [{ ...facts(o), untrusted_text: h.content }] : [];
      });
      return { result: { results, dropped_filters: dropped }, dropped };
    },

    async filter_listings(a) {
      const budget = await deps.budget.amountFor(user.id);
      const amenityKeys = await deps.amenityKeys();
      const destinations = deps.destinations.list();
      const { query, dropped } = mapFilterListingsArgs(a, {
        amenityKeys, destinationIds: destinations.map((d) => d.id), hasBudget: budget !== undefined,
      });
      const page = await deps.housing.search(query, { budget });
      const results = page.items.map((o) => ({
        ...facts(o),
        ...(o.commute && { commute: commuteFacts(o.commute) }),
        ...(o.nearby && { nearby: o.nearby.map((n) => nearbyFacts(n as AssistantNearby)) }),
      }));
      const result = { total: page.total, results, dropped_filters: dropped };
      if (page.total !== 0) return { result, dropped };

      const destination = destinations.find((d) => d.id === query.destination);
      const question = [
        query.housing_type?.replaceAll('_', ' ').replaceAll(',', ' '),
        query.amenities?.replaceAll(',', ' '),
        query.near?.replaceAll(',', ' '),
        destination?.display_name,
        query.city,
      ].filter(Boolean).join(' ') || 'student housing';
      const { max_rent, max_total } = query;
      const filters = {
        ...(max_rent !== undefined && { max_rent: Math.round(Number(max_rent) * 1.1) }),
        ...(max_total !== undefined && { max_total: Math.round(Number(max_total) * 1.1) }),
      };

      let hits: RetrievalHit[];
      try {
        hits = await deps.retrieval.search({ question, filters, limit: 3, sources: ['listing'] });
      } catch {
        return { result, dropped };
      }
      const ids = hits.flatMap((hit) => hit.source === 'listing' ? [hit.listing_id] : []);
      const options = ids.length ? await deps.housing.getMany(ids) : [];
      const closest = {
        relaxed: Object.keys(query)
          .filter((key) => !['max_rent', 'max_total', 'sort', 'page', 'page_size'].includes(key))
          .sort(),
        price_cap_raised_pct: Object.keys(filters).length ? 10 : null,
        results: options.map((o) => {
          const commute = destination && deps.destinations.estimates(o.location, destination)[0];
          return { ...facts(o), ...(commute && { commute: commuteFacts(commute) }) };
        }),
      };
      return { result: { ...result, closest }, dropped };
    },

    async get_listings(a) {
      const results = await Promise.all(listingIds(a).map(async (id) => {
        const o = await visible(id);
        if (!o) return { listing_id: id, error: 'not found' };
        return {
          ...facts(o),
          commutes: deps.destinations.estimates(o.location).map(commuteFacts),
          nearby: deps.places.nearest(o.location, ASSISTANT_PLACE_CATEGORIES).map(nearbyFacts),
        };
      }));
      return { result: { results } };
    },

    async place_distance(a) {
      if (typeof a.place !== 'string' || a.place.trim() === '' || a.place.length > 100) {
        throw AppError.badRequest('place must be 1 to 100 characters');
      }
      const idList = listingIds(a);
      const [place, ...others] = deps.places.findByName(a.place, 3);
      if (!place) return { result: { error: 'no place found with that name' } };
      const results = await Promise.all(idList.map(async (id) => {
        const o = await visible(id);
        if (!o) return { listing_id: id, error: 'not found' };
        const d = distanceMetres(o.location, place);
        return { listing_id: id, ref: facts(o).ref, title: o.name, distance_m: d, walking_minutes: walkingMinutes(d) };
      }));
      return {
        result: {
          place: { ref: placeRef(place), name: place.name, category: place.category, address: place.address },
          other_matches: others.map((p) => p.name),
          results,
        },
      };
    },

    async saved_homes() {
      const page = await deps.favorites.list(user.id, { page: '1', page_size: '20' });
      const results = page.items.map((o) => ({
        ...facts(o), budget_status: o.budget_status, remaining_eur: o.remaining, over_by_eur: o.over_by,
      }));
      return { result: { total: page.total, results } };
    },
  };

  return {
    async run(name: string, args: unknown): Promise<{ result: object; log: ToolCallLog }> {
      const fail = (error: string) => ({ result: { error }, log: { name, args, error } });
      const handler = Object.hasOwn(handlers, name) ? handlers[name]! : undefined;
      if (!handler) return fail('unknown tool');
      const a = args ?? {};
      if (typeof a !== 'object' || Array.isArray(a)) return fail('arguments must be an object');
      try {
        const { result, dropped } = await handler(a as Obj);
        return { result, log: { name, args, ...(dropped?.length && { dropped_filters: dropped }) } };
      } catch (e) {
        if (e instanceof AppError) return fail(e.message);
        throw e;
      }
    },
  };
}

export type ToolRunner = ReturnType<typeof createToolRunner>;
