import { resolveDestination } from "../data/destinations";
import type { AuthSession } from "../lib/auth";
import {
  readCommutes,
  readErrorMessage,
  type Commute,
} from "../lib/housing";
import type { Destination } from "../types/transport";
import { authenticatedFetch } from "./authService";

const DISTANCE_API = "/api/distance";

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

export async function fetchCommutes(
  housingId: string,
  session?: AuthSession | null,
  destinationId?: string,
): Promise<Commute[]> {
  const params = new URLSearchParams({ housing_id: housingId });
  const destination = destinationId ? resolveDestination(destinationId) : undefined;
  if (destination?.id.startsWith("custom:")) {
    params.set("destination_latitude", String(destination.coordinates.lat));
    params.set("destination_longitude", String(destination.coordinates.lng));
    params.set("destination_name", destination.displayName);
  }
  const url = `${DISTANCE_API}?${params}`;
  const response = session
    ? await authenticatedFetch(session, url)
    : await fetch(url);

  const result = readCommutes(await requireSuccess(response));
  return destination?.id.startsWith("custom:") ? [...result, ...await fetchCommutes(housingId, session)] : result;
}

export function commuteToDestination(commute: Commute): Destination {
  const { destination } = commute;
  return {
    id: destination.id,
    institution: destination.institution,
    campus: destination.campus,
    displayName: destination.display_name,
    coordinates: {
      lat: destination.latitude,
      lng: destination.longitude,
    },
  };
}
