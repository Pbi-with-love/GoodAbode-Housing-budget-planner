import {
  readErrorMessage,
  readOptions,
  type HousingOption,
  type HousingType,
} from "../lib/housing";

const HOUSING_API = "/api/housing-option";

export type HousingDraft = {
  location: {
    address: string;
    city: string;
    postal_code: string;
    country: string;
    latitude: number;
    longitude: number;
  };
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  housing_type: HousingType;
  description?: string;
  images: string[];
  amenities: string[];
};

export type HousingUpdate = HousingDraft & {
  id: string;
};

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

function requireOneOption(payload: unknown): HousingOption {
  // Create and update responses use the same `{ options: [...] }` envelope.
  const option = readOptions(payload)[0];

  if (!option) {
    throw new Error("The server returned an invalid housing option.");
  }

  return option;
}

export async function listHousingOptions(): Promise<HousingOption[]> {
  const response = await fetch(HOUSING_API);
  const payload = await requireSuccess(response);

  return readOptions(payload);
}

export async function createHousingOption(
  draft: HousingDraft,
): Promise<HousingOption> {
  const response = await fetch(HOUSING_API, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(draft),
  });

  return requireOneOption(await requireSuccess(response));
}

export async function updateHousingOption(
  update: HousingUpdate,
): Promise<HousingOption> {
  const response = await fetch(HOUSING_API, {
    method: "PUT",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(update),
  });

  return requireOneOption(await requireSuccess(response));
}

export async function deleteHousingOption(id: string): Promise<void> {
  const response = await fetch(`${HOUSING_API}?id=${encodeURIComponent(id)}`, {
    method: "DELETE",
  });

  if (!response.ok) {
    const payload = await readPayload(response);
    throw new Error(readErrorMessage(payload));
  }
}
