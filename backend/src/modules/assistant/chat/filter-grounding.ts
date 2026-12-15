import type { DroppedFilter } from '../retrieval/listing-filters.js';

export const UNGROUNDED = "not in the user's messages";

export function groundToolArgs(_name: string, _args: unknown, _userTexts: string[]): { args: unknown; dropped: DroppedFilter[] } {
  throw new Error('not implemented');
}
