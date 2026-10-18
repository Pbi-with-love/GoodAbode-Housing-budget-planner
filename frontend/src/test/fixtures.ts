import type { Budget, HousingOption } from "../lib/housing";

export const USER_ID = "11111111-1111-1111-1111-111111111111";
export const OPTION_ID = "22222222-2222-2222-2222-222222222222";

export function jsonResponse(body: unknown, status = 200): Response {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  } as unknown as Response;
}

export function makeBudget(overrides: Partial<Budget> = {}): Budget {
  return {
    id: "33333333-3333-3333-3333-333333333333",
    user_id: USER_ID,
    amount: 1500,
    ...overrides,
  };
}

export function makeOption(
  overrides: Partial<HousingOption> = {},
): HousingOption {
  return {
    id: OPTION_ID,
    name: "Kaleva studio",
    rent: 650,
    utilities: 60,
    internet: 20,
    bedrooms: 1,
    bathrooms: 1,
    size_m2: 35,
    description: "Bright studio near the tram.",
    location: {
      id: "44444444-4444-4444-4444-444444444444",
      address: "Kalevantie 1",
      city: "Tampere",
      postal_code: "33100",
      country: "Finland",
      latitude: 61.4968,
      longitude: 23.7886,
    },
    images: [
      {
        id: "55555555-5555-5555-5555-555555555555",
        housing_id: OPTION_ID,
        image_url: "https://example.com/home.jpg",
        display_order: 0,
      },
    ],
    amenities: [
      { id: "66666666-6666-6666-6666-666666666666", name: "sauna" },
    ],
    total: 730,
    status: "within",
    remaining: 770,
    ...overrides,
  };
}
