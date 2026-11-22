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
): Promise<Commute[]> {
  const url = `${DISTANCE_API}?housing_id=${encodeURIComponent(housingId)}`;
  const response = session
    ? await authenticatedFetch(session, url)
    : await fetch(url);

  return readCommutes(await requireSuccess(response));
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
