import type { AuthSession } from "../lib/auth";
import {
  readCollection,
  readCollections,
  readFavoriteIds,
  type Collection,
} from "../lib/favorites";
import {
  readErrorMessage,
  readOptionPage,
  type HousingOption,
} from "../lib/housing";
import { authenticatedFetch } from "./authService";

const FAVORITES_API = "/api/favorites";
const COLLECTIONS_API = "/api/collections";

async function readPayload(response: Response): Promise<unknown> {
  return response.json().catch(() => null);
}

async function requireSuccess(response: Response): Promise<unknown> {
  const payload = await readPayload(response);

  if (!response.ok) {
    throw new Error(readErrorMessage(payload));
  }

  return payload;
}

async function requireCollection(payload: unknown): Promise<Collection> {
  const collection = readCollection(payload);

  if (!collection) {
    throw new Error("The server returned an invalid collection.");
  }

  return collection;
}

const PAGE_SIZE = 100;

/** Reads every page so callers still get the full list. */
async function fetchAllPages(
  session: AuthSession,
  url: string,
): Promise<HousingOption[]> {
  const all: HousingOption[] = [];

  for (let page = 1; ; page++) {
    const response = await authenticatedFetch(
      session,
      `${url}?page=${page}&page_size=${PAGE_SIZE}`,
    );
    const result = readOptionPage(await requireSuccess(response));
    all.push(...result.items);

    if (all.length >= result.total || result.items.length === 0) {
      return all;
    }
  }
}

export async function fetchFavoriteIds(session: AuthSession): Promise<string[]> {
  const response = await authenticatedFetch(session, `${FAVORITES_API}/ids`);
  return readFavoriteIds(await requireSuccess(response));
}

export async function fetchFavorites(
  session: AuthSession,
): Promise<HousingOption[]> {
  return fetchAllPages(session, FAVORITES_API);
}

export async function addFavorite(
  session: AuthSession,
  housingId: string,
): Promise<void> {
  const response = await authenticatedFetch(session, FAVORITES_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ housing_id: housingId }),
  });

  if (!response.ok) {
    throw new Error(readErrorMessage(await readPayload(response)));
  }
}

export async function removeFavorite(
  session: AuthSession,
  housingId: string,
): Promise<void> {
  const response = await authenticatedFetch(
    session,
    `${FAVORITES_API}/${encodeURIComponent(housingId)}`,
    { method: "DELETE" },
  );

  if (!response.ok) {
    throw new Error(readErrorMessage(await readPayload(response)));
  }
}

export async function fetchCollections(
  session: AuthSession,
): Promise<Collection[]> {
  const response = await authenticatedFetch(session, COLLECTIONS_API);
  return readCollections(await requireSuccess(response));
}

export async function createCollection(
  session: AuthSession,
  name: string,
): Promise<Collection> {
  const response = await authenticatedFetch(session, COLLECTIONS_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name }),
  });

  return requireCollection(await requireSuccess(response));
}

export async function renameCollection(
  session: AuthSession,
  id: string,
  name: string,
): Promise<Collection> {
  const response = await authenticatedFetch(
    session,
    `${COLLECTIONS_API}/${encodeURIComponent(id)}`,
    {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    },
  );

  return requireCollection(await requireSuccess(response));
}

export async function deleteCollection(
  session: AuthSession,
  id: string,
): Promise<void> {
  const response = await authenticatedFetch(
    session,
    `${COLLECTIONS_API}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );

  if (!response.ok) {
    throw new Error(readErrorMessage(await readPayload(response)));
  }
}

export async function fetchCollectionItems(
  session: AuthSession,
  id: string,
): Promise<HousingOption[]> {
  return fetchAllPages(
    session,
    `${COLLECTIONS_API}/${encodeURIComponent(id)}/items`,
  );
}

export async function addToCollection(
  session: AuthSession,
  collectionId: string,
  housingId: string,
): Promise<void> {
  const response = await authenticatedFetch(
    session,
    `${COLLECTIONS_API}/${encodeURIComponent(collectionId)}/items`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ housing_id: housingId }),
    },
  );

  if (!response.ok) {
    throw new Error(readErrorMessage(await readPayload(response)));
  }
}

export async function removeFromCollection(
  session: AuthSession,
  collectionId: string,
  housingId: string,
): Promise<void> {
  const response = await authenticatedFetch(
    session,
    `${COLLECTIONS_API}/${encodeURIComponent(collectionId)}/items/${encodeURIComponent(housingId)}`,
    { method: "DELETE" },
  );

  if (!response.ok) {
    throw new Error(readErrorMessage(await readPayload(response)));
  }
}
