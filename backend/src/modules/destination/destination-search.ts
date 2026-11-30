import { z } from 'zod';
import { AppError } from '../../shared/errors.js';
import type { Destination } from './destination.model.js';

export function customDestination(latitude: number, longitude: number, name: string): Destination {
  return { id: `custom:${latitude}:${longitude}:${encodeURIComponent(name)}`, institution: 'Selected destination', campus: name, display_name: name, address: name, latitude, longitude };
}
const Feature = z.object({
  geometry: z.object({ coordinates: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]) }),
  properties: z.object({ name: z.string().optional(), street: z.string().optional(), housenumber: z.string().optional(), city: z.string().optional(), locality: z.string().optional(), country: z.string().optional() }),
});
export class DestinationSearch {
  private readonly cache = new Map<string, { at: number; items: Destination[] }>();
  private readonly pending = new Map<string, Promise<Destination[]>>();
  private queue: Promise<unknown> = Promise.resolve();
  private lastRequest = 0;
  constructor(private readonly endpoint: string, private readonly fetcher: typeof fetch = fetch) {}

  search(input: unknown): Promise<Destination[]> {
    const result = z.string().trim().min(3, 'Enter at least 3 characters.').max(150, 'Use a shorter destination.').safeParse(input);
    if (!result.success) throw AppError.badRequest(result.error.errors[0]!.message);
    const query = result.data;
    const key = query.toLocaleLowerCase();
    const cached = this.cache.get(key);
    if (cached && Date.now() - cached.at < 600000) return Promise.resolve(cached.items);
    const existing = this.pending.get(key);
    if (existing) return existing;
    if (this.pending.size >= 5) throw AppError.badRequest('Destination search is busy. Please try again shortly.');
    const request = this.queue.then(async () => {
      const delay = Math.max(0, 1000 - (Date.now() - this.lastRequest));
      if (delay) await new Promise(resolve => setTimeout(resolve, delay));
      this.lastRequest = Date.now();
      const url = new URL(this.endpoint);
      url.searchParams.set('q', query);
      url.searchParams.set('limit', '5');
      url.searchParams.set('lang', 'en');
      url.searchParams.set('lat', '61.4978');
      url.searchParams.set('lon', '23.761');
      try {
        const response = await this.fetcher(url, { signal: AbortSignal.timeout(10000), headers: { 'User-Agent': 'GoodAbode/1.0 housing destination search', Accept: 'application/json' } });
        if (!response.ok) throw new Error('provider unavailable');
        const body = z.object({ features: z.array(z.unknown()) }).parse(await response.json());
        const unique = new Map<string, Destination>();
        for (const value of body.features) {
          const feature = Feature.safeParse(value);
          if (!feature.success) continue;
          const { properties: p, geometry } = feature.data;
          const street = [p.street, p.housenumber].filter(Boolean).join(' ');
          const name = [...new Set([p.name, street, p.city ?? p.locality, p.country].filter(Boolean))].join(', ').slice(0, 150);
          if (!name) continue;
          const [longitude, latitude] = geometry.coordinates;
          const item = customDestination(latitude, longitude, name);
          unique.set(item.id, item);
        }
        const items = [...unique.values()].slice(0, 5);
        if (this.cache.size >= 100) this.cache.delete(this.cache.keys().next().value!);
        this.cache.set(key, { at: Date.now(), items });
        return items;
      } catch { throw AppError.unavailable('Destination search is unavailable. Try again or choose a campus.', 'destination_search_unavailable'); }
    });
    this.queue = request.catch(() => undefined);
    this.pending.set(key, request);
    void request.finally(() => this.pending.delete(key)).catch(() => undefined);
    return request;
  }
}
