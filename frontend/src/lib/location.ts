// Client-side types and parsers for the locations backend. A location is the
// shared address record referenced by housing options.

export type Location = {
  id: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: number;
  longitude: number;
};

export type LocationDraft = Omit<Location, "id">;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isLocation(value: unknown): value is Location {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    typeof value.address === "string" &&
    typeof value.city === "string" &&
    typeof value.postal_code === "string" &&
    typeof value.country === "string" &&
    typeof value.latitude === "number" &&
    typeof value.longitude === "number"
  );
}

export function readLocations(value: unknown): Location[] {
  if (!Array.isArray(value)) {
    return [];
  }

  return value.filter(isLocation);
}

export function readLocation(value: unknown): Location | null {
  return isLocation(value) ? value : null;
}
