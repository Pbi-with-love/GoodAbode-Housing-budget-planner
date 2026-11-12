// Client-side types and helpers for the housing/budget backend. The backend is
// the source of truth for totals and budget status; these helpers only parse and
// format what it returns.

export type BudgetStatus = "no_budget" | "within" | "over";

export type FormStatus = "idle" | "submitting" | "error" | "success";

export const HOUSING_TYPES = [
  { value: "studio", label: "Studio" },
  { value: "private_apartment", label: "Private apartment" },
  { value: "shared_apartment", label: "Shared apartment / room" },
  { value: "family_apartment", label: "Family apartment" },
] as const;

export type HousingType = (typeof HOUSING_TYPES)[number]["value"];

function isHousingType(value: unknown): value is HousingType {
  return HOUSING_TYPES.some((housingType) => housingType.value === value);
}

export type HousingLocation = {
  id: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: number;
  longitude: number;
};

export type HousingImageUrls = {
  thumb: string;
  medium: string;
  large: string;
};

export type HousingImage = {
  id: string;
  urls: HousingImageUrls;
  width: number;
  height: number;
  display_order: number;
};

export type Amenity = {
  id: string;
  name: string;
};

export type HousingOption = {
  id: string;
  location: HousingLocation;
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  housing_type: HousingType;
  description: string | null;
  images: HousingImage[];
  amenities: Amenity[];
  total: number;
  budget_status: BudgetStatus;
  remaining?: number;
  over_by?: number;
};

export type BudgetSuccess = { amount: number; message: string };

export function isBudgetSuccess(value: unknown): value is BudgetSuccess {
  return (
    typeof value === "object" &&
    value !== null &&
    "amount" in value &&
    typeof value.amount === "number" &&
    "message" in value &&
    typeof value.message === "string"
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
function isHousingLocation(value: unknown): value is HousingLocation {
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

function isHousingImage(value: unknown): value is HousingImage {
  if (!isRecord(value)) {
    return false;
  }

  return (
    typeof value.id === "string" &&
    isRecord(value.urls) &&
    typeof value.urls.thumb === "string" &&
    typeof value.urls.medium === "string" &&
    typeof value.urls.large === "string" &&
    typeof value.width === "number" &&
    typeof value.height === "number" &&
    typeof value.display_order === "number"
  );
}
function isAmenity(value: unknown): value is Amenity {
  if (!isRecord(value)) {
    return false;
  }
  return typeof value.id === "string" && typeof value.name === "string";
}
export function isHousingOption(value: unknown): value is HousingOption {
  if (!isRecord(value)) {
    return false;
  }

  const validStatus =
    value.budget_status === "no_budget" ||
    value.budget_status === "within" ||
    value.budget_status === "over";

  return (
    typeof value.id === "string" &&
    isHousingLocation(value.location) &&
    typeof value.name === "string" &&
    typeof value.rent === "number" &&
    typeof value.utilities === "number" &&
    typeof value.internet === "number" &&
    typeof value.bedrooms === "number" &&
    typeof value.bathrooms === "number" &&
    typeof value.size_m2 === "number" &&
    isHousingType(value.housing_type) &&
    (typeof value.description === "string" || value.description === null) &&
    Array.isArray(value.images) &&
    value.images.every(isHousingImage) &&
    Array.isArray(value.amenities) &&
    value.amenities.every(isAmenity) &&
    typeof value.total === "number" &&
    validStatus
  );
}

/** Reads the backend response `{ options: [...] }`. */
export function readOptions(value: unknown): HousingOption[] {
  if (!isRecord(value) || !Array.isArray(value.options)) {
    throw new Error("The server returned an invalid housing options response.");
  }

  if (!value.options.every(isHousingOption)) {
    throw new Error("The server returned an invalid housing option.");
  }

  return value.options;
}

export type OptionPage = {
  items: HousingOption[];
  page: number;
  page_size: number;
  total: number;
};

/** Reads the backend page `{ items, page, page_size, total }`. */
export function readOptionPage(value: unknown): OptionPage {
  if (
    !isRecord(value) ||
    !Array.isArray(value.items) ||
    typeof value.page !== "number" ||
    typeof value.page_size !== "number" ||
    typeof value.total !== "number"
  ) {
    throw new Error("The server returned an invalid housing options response.");
  }

  if (!value.items.every(isHousingOption)) {
    throw new Error("The server returned an invalid housing option.");
  }

  return value as OptionPage;
}

export function readOption(value: unknown): HousingOption | null {
  return readOptions(value)[0] ?? null;
}

export function readBudget(value: unknown): number | null {
  if (typeof value !== "object" || value === null || !("amount" in value)) {
    return null;
  }
  const amount = (value as { amount: unknown }).amount;
  return typeof amount === "number" ? amount : null;
}

export function readErrorMessage(value: unknown): string {
  if (
    typeof value === "object" &&
    value !== null &&
    "error" in value &&
    typeof value.error === "string"
  ) {
    return value.error;
  }
  return "That did not work. Please try again.";
}

/** Formats a euro amount with two decimals and the euro sign. */
export function money(value: number): string {
  return `€${value.toFixed(2)}`;
}

/**
 * The backend prefixes every validation error with the field it refers to
 * (for example "Rent is required."), so only the offending input is marked
 * invalid instead of all of them.
 */
export function invalidOptionField(message: string): string | null {
  for (const label of ["Name", "Rent", "Utilities", "Internet"]) {
    if (message.startsWith(label)) {
      return label.toLowerCase();
    }
  }
  return null;
}
