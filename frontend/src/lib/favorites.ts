// Client-side types and parsers for saved housing options (favorites) and
// collections. The backend is the source of truth; these helpers only parse
// what it returns.

export type Collection = {
  id: string;
  name: string;
  created_at: string;
  item_count: number;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isCollection(value: unknown): value is Collection {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.created_at === "string" &&
    typeof value.item_count === "number"
  );
}

export function readCollection(value: unknown): Collection | null {
  return isCollection(value) ? value : null;
}

/** Reads the GET response `{ collections: [...] }`. */
export function readCollections(value: unknown): Collection[] {
  if (!isRecord(value) || !Array.isArray(value.collections)) {
    return [];
  }

  return value.collections.filter(isCollection);
}

/** Reads the GET response `{ housing_ids: [...] }`. */
export function readFavoriteIds(value: unknown): string[] {
  if (!isRecord(value) || !Array.isArray(value.housing_ids)) {
    return [];
  }

  return value.housing_ids.filter(
    (id): id is string => typeof id === "string",
  );
}
