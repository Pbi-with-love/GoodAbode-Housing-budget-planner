import type { AuthSession } from "../lib/auth";
import { readErrorMessage } from "../lib/housing";
import {
  readLocation,
  readLocations,
  type Location,
  type LocationDraft,
} from "../lib/location";
import { authenticatedFetch } from "./authService";

const LOCATIONS_API = "/api/locations";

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

async function requireLocation(payload: unknown): Promise<Location> {
  const location = readLocation(payload);

  if (!location) {
    throw new Error("The server returned an invalid location.");
  }

  return location;
}

export async function listLocations(): Promise<Location[]> {
  const response = await fetch(LOCATIONS_API);
  const payload = await requireSuccess(response);

  return readLocations(payload);
}

export async function createLocation(
  session: AuthSession,
  draft: LocationDraft,
): Promise<Location> {
  const response = await authenticatedFetch(session, LOCATIONS_API, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(draft),
  });

  return requireLocation(await requireSuccess(response));
}

export async function updateLocation(
  session: AuthSession,
  id: string,
  draft: LocationDraft,
): Promise<Location> {
  const response = await authenticatedFetch(
    session,
    `${LOCATIONS_API}/${encodeURIComponent(id)}`,
    {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(draft),
    },
  );

  return requireLocation(await requireSuccess(response));
}

export async function deleteLocation(
  session: AuthSession,
  id: string,
): Promise<void> {
  const response = await authenticatedFetch(
    session,
    `${LOCATIONS_API}/${encodeURIComponent(id)}`,
    { method: "DELETE" },
  );

  if (!response.ok) {
    const payload = await readPayload(response);
    throw new Error(readErrorMessage(payload));
  }
}
