// Wire types and formatting helpers for the budget/housing API. The backend
// owns totals and status; this module only parses, formats and serialises.

export type BudgetStatus = "no_budget" | "within" | "over";

export type FormStatus = "idle" | "submitting" | "error" | "success";

export type Budget = {
  id: string;
  user_id: string;
  amount: number;
};

export type Location = {
  id: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: number;
  longitude: number;
};

export type HousingImage = {
  id: string;
  housing_id: string;
  image_url: string;
  display_order: number;
};

export type Amenity = {
  id: string;
  name: string;
};

export type HousingOption = {
  id: string;
  name: string;
  rent: number;
  utilities: number;
  internet: number;
  bedrooms: number;
  bathrooms: number;
  size_m2: number;
  description: string | null;
  location: Location;
  images: HousingImage[];
  amenities: Amenity[];
  total: number;
  status: BudgetStatus;
  remaining?: number;
  over_by?: number;
};

/** The editable form fields, all held as strings so the backend validates them. */
export type HousingFormValues = {
  name: string;
  address: string;
  city: string;
  postal_code: string;
  country: string;
  latitude: string;
  longitude: string;
  rent: string;
  utilities: string;
  internet: string;
  bedrooms: string;
  bathrooms: string;
  size_m2: string;
  description: string;
  amenities: string;
  images: string;
};

export type HousingField = keyof HousingFormValues;

/** The request body accepted by POST/PUT /api/housing-option. */
export type HousingPayload = {
  name: string;
  rent: string;
  utilities: number | string;
  internet: number | string;
  location: {
    address: string;
    city: string;
    postal_code: string;
    country: string;
    latitude: string;
    longitude: string;
  };
  bedrooms: number | string;
  bathrooms: number | string;
  size_m2: string;
  description: string;
  amenities: string[];
  images: string[];
};

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isBudget(value: unknown): value is Budget {
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.user_id === "string" &&
    typeof value.amount === "number"
  );
}

function isLocation(value: unknown): value is Location {
  return (
    isRecord(value) &&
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
  return (
    isRecord(value) &&
    typeof value.id === "string" &&
    typeof value.housing_id === "string" &&
    typeof value.image_url === "string" &&
    typeof value.display_order === "number"
  );
}

function isAmenity(value: unknown): value is Amenity {
  return isRecord(value) && typeof value.id === "string" && typeof value.name === "string";
}

export function isHousingOption(value: unknown): value is HousingOption {
  if (!isRecord(value)) {
    return false;
  }
  return (
    typeof value.id === "string" &&
    typeof value.name === "string" &&
    typeof value.rent === "number" &&
    typeof value.utilities === "number" &&
    typeof value.internet === "number" &&
    typeof value.bedrooms === "number" &&
    typeof value.bathrooms === "number" &&
    typeof value.size_m2 === "number" &&
    (value.description === null || typeof value.description === "string") &&
    isLocation(value.location) &&
    Array.isArray(value.images) &&
    value.images.every(isHousingImage) &&
    Array.isArray(value.amenities) &&
    value.amenities.every(isAmenity) &&
    typeof value.total === "number" &&
    (value.status === "no_budget" ||
      value.status === "within" ||
      value.status === "over")
  );
}

/**
 * Reads `{ budget: Budget | null }`, the shape returned by GET /api/budget.
 * Returns null when no budget is stored; callers that need to tell "none"
 * apart from "malformed" check the envelope first.
 */
export function readBudget(value: unknown): Budget | null {
  if (!isRecord(value)) {
    return null;
  }
  const candidate = "budget" in value ? value.budget : value;
  return isBudget(candidate) ? candidate : null;
}

/** Reads `{ options: [...] }`, or null when the envelope is malformed. */
export function readOptions(value: unknown): HousingOption[] | null {
  if (!isRecord(value) || !Array.isArray(value.options)) {
    return null;
  }
  return value.options.every(isHousingOption)
    ? (value.options as HousingOption[])
    : null;
}

/** Formats a euro amount with Finnish grouping and cents. */
const euro = new Intl.NumberFormat("fi-FI", {
  style: "currency",
  currency: "EUR",
});

export function money(value: number): string {
  return euro.format(value);
}

/** Splits the comma-separated inputs used for amenities and image URLs. */
export function splitList(value: string): string[] {
  return value
    .split(/[,\n]/)
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
}

function optionalMoney(value: string): string | number {
  return value.trim() === "" ? 0 : value.trim();
}

function optionalCount(value: string): string | number {
  return value.trim() === "" ? 0 : value.trim();
}

export function toHousingPayload(values: HousingFormValues): HousingPayload {
  return {
    name: values.name.trim(),
    rent: values.rent.trim(),
    utilities: optionalMoney(values.utilities),
    internet: optionalMoney(values.internet),
    location: {
      address: values.address.trim(),
      city: values.city.trim(),
      postal_code: values.postal_code.trim(),
      country: values.country.trim(),
      latitude: values.latitude.trim(),
      longitude: values.longitude.trim(),
    },
    bedrooms: optionalCount(values.bedrooms),
    bathrooms: optionalCount(values.bathrooms),
    size_m2: values.size_m2.trim(),
    description: values.description.trim(),
    amenities: splitList(values.amenities),
    images: splitList(values.images),
  };
}

export function emptyHousingForm(): HousingFormValues {
  return {
    name: "",
    address: "",
    city: "Tampere",
    postal_code: "",
    country: "Finland",
    latitude: "61.489",
    longitude: "23.81",
    rent: "",
    utilities: "",
    internet: "",
    bedrooms: "",
    bathrooms: "",
    size_m2: "",
    description: "",
    amenities: "",
    images: "",
  };
}

/** Fills the form from a stored option so editing does not start from blank. */
export function formFromOption(option: HousingOption): HousingFormValues {
  return {
    name: option.name,
    address: option.location.address,
    city: option.location.city,
    postal_code: option.location.postal_code,
    country: option.location.country,
    latitude: String(option.location.latitude),
    longitude: String(option.location.longitude),
    rent: String(option.rent),
    utilities: String(option.utilities),
    internet: String(option.internet),
    bedrooms: String(option.bedrooms),
    bathrooms: String(option.bathrooms),
    size_m2: String(option.size_m2),
    description: option.description ?? "",
    amenities: option.amenities.map((amenity) => amenity.name).join(", "),
    images: option.images
      .slice()
      .sort((a, b) => a.display_order - b.display_order)
      .map((image) => image.image_url)
      .join(", "),
  };
}

const FIELD_PREFIXES: Array<[string, HousingField]> = [
  ["Postal code", "postal_code"],
  ["Address", "address"],
  ["Amenities", "amenities"],
  ["Bathrooms", "bathrooms"],
  ["Bedrooms", "bedrooms"],
  ["Country", "country"],
  ["Description", "description"],
  ["Internet", "internet"],
  ["Latitude", "latitude"],
  ["Longitude", "longitude"],
  ["Utilities", "utilities"],
  ["Images", "images"],
  ["Name", "name"],
  ["Rent", "rent"],
  ["Size", "size_m2"],
  ["City", "city"],
];

/**
 * The backend prefixes every validation error with the field it refers to
 * (for example "Rent is required."), so only the offending input is marked
 * invalid instead of all of them.
 */
export function invalidOptionField(message: string): HousingField | null {
  for (const [prefix, field] of FIELD_PREFIXES) {
    if (message.startsWith(prefix)) {
      return field;
    }
  }
  return null;
}
