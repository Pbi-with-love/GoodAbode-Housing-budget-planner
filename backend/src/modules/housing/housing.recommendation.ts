import type { HousingOption } from './housing.model.js';
import { total as monthlyTotal } from './housing.model.js';
import type { NearbyPlace, PlaceCategory } from '../places/places.model.js';
import { roundToCents } from '../../shared/utils.js';

/**
 * How much the score weights each answered preference. Proximity leads because
 * "close to public transport, a hospital or a kindergarten" is what the user
 * asked for; the budget only separates homes that are otherwise similar.
 */
export const PROXIMITY_WEIGHT = 70;
export const BUDGET_WEIGHT = 30;

/** Wording shared by the reasons so the UI never invents its own labels. */
export const PLACE_CATEGORY_LABELS: Record<PlaceCategory, string> = {
  transport: 'public transport',
  grocery: 'grocery store',
  hospital: 'hospital or health centre',
  kindergarten: 'kindergarten',
};

export interface RecommendationPreferences {
  near: readonly PlaceCategory[];
  max_nearby_m: number;
  /** The signed-in user's monthly budget; absent for guests. */
  budget?: number;
}

export interface Recommendation {
  /** 0–100, scaled to the preferences that could be answered. */
  score: number;
  /** The requested categories that are within the radius. */
  matched: PlaceCategory[];
  reasons: string[];
}

function euros(amount: number): string {
  return `€${amount.toFixed(2)}`;
}

/**
 * Scores one listing against the user's preferences.
 *
 * Proximity gives full marks at 0 m and none at the radius, averaged over the
 * requested categories; a home inside the radius for all of them therefore beats
 * one that is barely inside. The budget adds full marks below the budget and
 * none at or above it, the same rule `summarize` uses for `budget_status`. The
 * earned points are scaled by the weights that could be answered, so a guest
 * without a budget is not punished for the missing half.
 */
export function recommend(
  option: HousingOption,
  nearby: readonly NearbyPlace[],
  preferences: RecommendationPreferences,
): Recommendation {
  const closest = new Map(nearby.map((item) => [item.category, item]));
  const matched: PlaceCategory[] = [];
  const reasons: string[] = [];
  let closeness = 0;

  for (const category of preferences.near) {
    const label = PLACE_CATEGORY_LABELS[category];
    const place = closest.get(category);

    if (place === undefined || place.distance_m > preferences.max_nearby_m) {
      reasons.push(`No ${label} within ${preferences.max_nearby_m} m.`);
      continue;
    }

    matched.push(category);
    closeness += 1 - place.distance_m / preferences.max_nearby_m;
    reasons.push(`${place.distance_m} m to ${place.place.name} (${label}).`);
  }

  const proximityShare = preferences.near.length === 0 ? undefined : closeness / preferences.near.length;

  let budgetShare: number | undefined;
  if (preferences.budget !== undefined) {
    const total = monthlyTotal(option);

    if (total < preferences.budget) {
      budgetShare = 1;
      reasons.push(`${euros(roundToCents(preferences.budget - total))} under your monthly budget.`);
    } else {
      budgetShare = 0;
      reasons.push(`${euros(roundToCents(total - preferences.budget))} over your monthly budget.`);
    }
  }

  const weightAvailable =
    (proximityShare === undefined ? 0 : PROXIMITY_WEIGHT) + (budgetShare === undefined ? 0 : BUDGET_WEIGHT);
  const points = (proximityShare ?? 0) * PROXIMITY_WEIGHT + (budgetShare ?? 0) * BUDGET_WEIGHT;

  return {
    score: weightAvailable === 0 ? 0 : Math.round((points / weightAvailable) * 100),
    matched,
    reasons,
  };
}
