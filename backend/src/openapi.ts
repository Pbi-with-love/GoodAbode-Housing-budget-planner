import { SendMessage, ReadMessage } from './modules/messaging/messaging.schema.js';
import { registerSocialOpenApi } from './modules/social/openapi.js';
import { OpenAPIRegistry, OpenApiGeneratorV3, extendZodWithOpenApi } from '@asteasolutions/zod-to-openapi';
import { z } from 'zod';
import { LISTING_SORTS } from './modules/housing/housing.schema.js';
import { BROWSE_SORTS } from './modules/housing/housing.browse.js';
import { PLACE_CATEGORIES } from './modules/places/places.model.js';

extendZodWithOpenApi(z);

const registry = new OpenAPIRegistry();

// ─── Security scheme ────────────────────────────────────────────────────────
const bearerAuth = registry.registerComponent('securitySchemes', 'bearer_auth', {
  type: 'http',
  scheme: 'bearer',
});

// ─── Reusable response schemas ──────────────────────────────────────────────

const UserSchema = registry.register(
  'User',
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    email: z.string().email(),
    role: z.enum(['tenant', 'landlord', 'admin']),
    phone: z.string().nullable(),
    avatar_url: z.string().nullable(),
    created_at: z.string(),
  }),
);

const AuthSessionSchema = registry.register(
  'AuthSession',
  z.object({
    user: UserSchema,
    access_token: z.string(),
    token_type: z.literal('Bearer'),
    expires_at: z.string(),
  }),
);

const LocationSchema = registry.register(
  'Location',
  z.object({
    id: z.string().uuid(),
    address: z.string(),
    city: z.string(),
    postal_code: z.string(),
    country: z.string(),
    latitude: z.number(),
    longitude: z.number(),
  }),
);

const LocationInputSchema = registry.register(
  'LocationInput',
  z.object({
    address: z.string(),
    city: z.string(),
    postal_code: z.string(),
    country: z.string(),
    latitude: z.number().min(-90).max(90),
    longitude: z.number().min(-180).max(180),
  }),
);

const BudgetSchema = registry.register(
  'Budget',
  z.object({
    id: z.string().uuid(),
    user_id: z.string().uuid(),
    amount: z.number(),
  }),
);

const CatalogueAmenitySchema = registry.register(
  'CatalogueAmenity',
  z.object({
    id: z.string().uuid(),
    key: z.string(),
    name: z.string(),
    category: z.enum(['basic', 'kitchen', 'building', 'outdoor', 'safety']),
    icon: z.string().nullable(),
  }),
);

const HousingImageSchema = registry.register(
  'ListingImage',
  z.object({
    id: z.string().uuid(),
    urls: z.object({ thumb: z.string(), medium: z.string(), large: z.string() }),
    width: z.number().int(),
    height: z.number().int(),
    display_order: z.number().int().openapi({ description: '0 = cover' }),
  }),
);

const DestinationSchema = registry.register(
  'Destination',
  z.object({
    id: z.string(),
    institution: z.string(),
    campus: z.string(),
    display_name: z.string(),
    address: z.string(),
    latitude: z.number(),
    longitude: z.number(),
  }),
);

const CommuteSchema = registry.register(
  'Commute',
  z.object({
    destination: DestinationSchema,
    distance_km: z.number(),
    walking_minutes: z.number().int(),
    cycling_minutes: z.number().int(),
    transit_minutes: z.number().int(),
    driving_minutes: z.number().int(),
  }),
);

const PublicUserSchema = registry.register(
  'PublicUser',
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    avatar_url: z.string().nullable(),
    listing_count: z.number().int(),
  }),
);

const PlaceSchema = registry.register(
  'Place',
  z.object({
    id: z.string(),
    name: z.string(),
    category: z.enum(PLACE_CATEGORIES),
    address: z.string(),
    latitude: z.number(),
    longitude: z.number(),
  }),
);

const NearbyPlaceSchema = registry.register(
  'NearbyPlace',
  z.object({
    category: z.enum(PLACE_CATEGORIES),
    place: PlaceSchema,
    distance_m: z.number().int().openapi({ description: 'Straight-line metres, not a route distance' }),
    walking_minutes: z.number().int().openapi({ description: 'Estimate at 4.8 km/h, rounded up' }),
  }),
);

const HousingSummarySchema = registry.register(
  'HousingSummary',
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    owner: PublicUserSchema.nullable(),
    status: z.enum(['draft', 'published', 'rented', 'archived']),
    location: LocationSchema,
    rent: z.number(),
    utilities: z.number(),
    internet: z.number(),
    deposit: z.number().nullable(),
    available_from: z.string().nullable().openapi({ description: 'YYYY-MM-DD' }),
    bedrooms: z.number().int(),
    bathrooms: z.number().int(),
    size_m2: z.number(),
    description: z.string().nullable(),
    housing_type: z.enum(['studio', 'private_apartment', 'shared_apartment', 'family_apartment']),
    images: z.array(HousingImageSchema),
    amenities: z.array(CatalogueAmenitySchema),
    published_at: z.string().nullable(),
    created_at: z.string(),
    updated_at: z.string(),
    total: z.number(),
    cost_per_m2: z.number(),
    budget_status: z.enum(['no_budget', 'within', 'over']),
    remaining: z.number().optional(),
    over_by: z.number().optional(),
    commute: CommuteSchema.optional().openapi({
      description: 'Present when the request includes a destination query parameter',
    }),
    nearby: z.array(NearbyPlaceSchema).optional().openapi({
      description: 'Nearest place of each requested category; present when the request includes near',
    }),
  }),
);

const RecommendationSchema = registry.register(
  'Recommendation',
  z.object({
    score: z.number().int().min(0).max(100).openapi({ description: '0–100, scaled to the preferences that could be answered' }),
    matched: z.array(z.enum(PLACE_CATEGORIES)).openapi({ description: 'Requested categories within the radius' }),
    reasons: z.array(z.string()).openapi({ description: 'Human-readable match reasons for the UI' }),
  }),
);

const RecommendationPageSchema = registry.register(
  'RecommendationPage',
  z.object({
    preferences: z.object({
      near: z.array(z.enum(PLACE_CATEGORIES)),
      max_nearby_m: z.number().int(),
      budget: z.number().optional().openapi({ description: 'Only for a signed-in user with a budget' }),
    }),
    items: z.array(HousingSummarySchema.extend({ recommendation: RecommendationSchema })),
    total: z.number().int().openapi({ description: 'Matching listings before the limit was applied' }),
  }),
);

const HousingInputSchema = registry.register(
  'HousingInput',
  z.object({
    name: z.string(),
    location: z.object({
      address: z.string(),
      city: z.string(),
      postal_code: z.string(),
      country: z.string(),
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
    }),
    rent: z.number().positive(),
    utilities: z.number().min(0),
    internet: z.number().min(0),
    bedrooms: z.number().int().min(0),
    bathrooms: z.number().int().min(0),
    size_m2: z.number().positive(),
    description: z.string().nullable().optional(),
    housing_type: z.enum(['studio', 'private_apartment', 'shared_apartment', 'family_apartment']),
    amenities: z.array(z.string()).optional(),
  }),
);

const ListingInputSchema = registry.register(
  'ListingInput',
  HousingInputSchema.omit({ amenities: true }).extend({
    amenity_ids: z.array(z.string().uuid()).max(100).optional().openapi({
      description: 'Amenity catalogue ids; on PATCH replaces the whole set',
    }),
    deposit: z.number().min(0).nullable().optional(),
    available_from: z.string().nullable().optional().openapi({ description: 'YYYY-MM-DD' }),
  }),
);

const ListingPatchSchema = registry.register('ListingPatch', ListingInputSchema.partial());

const ErrorSchema = registry.register(
  'Error',
  z.object({
    error: z.string(),
    code: z.string(),
  }),
);

const CollectionSchema = registry.register(
  'Collection',
  z.object({
    id: z.string().uuid(),
    name: z.string(),
    created_at: z.string(),
    item_count: z.number().int(),
  }),
);

const CollectionInputSchema = registry.register(
  'CollectionInput',
  z.object({
    name: z.string(),
  }),
);

const FavoriteIdsSchema = registry.register(
  'FavoriteIds',
  z.object({
    housing_ids: z.array(z.string().uuid()),
  }),
);

// ─── Destination and distance schemas ───────────────────────────────────────

const GeoPointSchema = registry.register(
  'GeoPoint',
  z.object({
    latitude: z.number(),
    longitude: z.number(),
  }),
);

const DistanceResponseSchema = registry.register(
  'DistanceResponse',
  z.object({
    origin: GeoPointSchema,
    distances: z.array(CommuteSchema),
  }),
);

const HealthSchema = registry.register(
  'Health',
  z.object({
    status: z.enum(['ok', 'degraded']),
    database: z.enum(['ok', 'unavailable']),
  }),
);

// ─── Authentication endpoints ───────────────────────────────────────────────

registry.registerPath({
  method: 'post',
  path: '/api/auth/register',
  tags: ['Authentication'],
  description: 'Register a new user account',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            name: z.string(),
            email: z.string().email(),
            password: z.string().min(8).max(128),
            role: z.enum(['tenant', 'landlord']).optional(),
          }),
        },
      },
    },
  },
  responses: {
    201: {
      description: 'User registered successfully',
      content: { 'application/json': { schema: AuthSessionSchema } },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    409: {
      description: 'Email already in use',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/login',
  tags: ['Authentication'],
  description: 'Log in with email and password',
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({
            email: z.string().email(),
            password: z.string(),
          }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Login successful',
      content: { 'application/json': { schema: AuthSessionSchema } },
    },
    401: {
      description: 'Invalid credentials',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/auth/logout',
  tags: ['Authentication'],
  description: 'Log out the current session',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    204: { description: 'Logged out successfully' },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/session',
  tags: ['Authentication'],
  description: 'Get the current authenticated user',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: {
      description: 'Current user',
      content: { 'application/json': { schema: UserSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

// ─── Amenity endpoints ──────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/amenities',
  tags: ['Amenities'],
  description: 'Public amenity catalogue, ordered by category then name',
  responses: {
    200: {
      description: 'List of amenities',
      headers: { 'Cache-Control': { description: 'max-age=3600', schema: { type: 'string' } } },
      content: { 'application/json': { schema: z.array(CatalogueAmenitySchema) } },
    },
    500: {
      description: 'Server error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

const AmenityBodyFields = {
  name: z.string().min(1).max(100),
  category: CatalogueAmenitySchema.shape.category,
  icon: z.string().min(1).max(100).nullable(),
};
const AmenityCreateSchema = registry.register(
  'AmenityInput',
  z.object({ key: z.string().min(1).max(50).regex(/^[a-z0-9_]+$/), ...AmenityBodyFields, icon: AmenityBodyFields.icon.optional() }),
);
const AmenityPatchSchema = registry.register('AmenityPatch', z.object(AmenityBodyFields).partial());
const amenityIdParams = z.object({ id: z.string().uuid() });
const err = (description: string) => ({ description, content: { 'application/json': { schema: ErrorSchema } } });

registry.registerPath({
  method: 'post',
  path: '/api/amenities',
  tags: ['Amenities'],
  description: 'Create an amenity (admin only)',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { content: { 'application/json': { schema: AmenityCreateSchema } } } },
  responses: {
    201: { description: 'Created', content: { 'application/json': { schema: CatalogueAmenitySchema } } },
    400: err('Invalid body'),
    401: err('Unauthorized'),
    403: err('Forbidden'),
    409: err('Key or name already taken (amenity_key_taken, amenity_name_taken)'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/amenities/{id}',
  tags: ['Amenities'],
  description: 'Update name, category or icon of an amenity (admin only); the key is immutable',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: amenityIdParams, body: { content: { 'application/json': { schema: AmenityPatchSchema } } } },
  responses: {
    200: { description: 'Updated', content: { 'application/json': { schema: CatalogueAmenitySchema } } },
    400: err('Invalid body, empty patch or key_immutable'),
    401: err('Unauthorized'),
    403: err('Forbidden'),
    404: err('amenity_not_found'),
    409: err('amenity_name_taken'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/amenities/{id}',
  tags: ['Amenities'],
  description: 'Delete an unused amenity (admin only)',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: amenityIdParams },
  responses: {
    204: { description: 'Deleted' },
    401: err('Unauthorized'),
    403: err('Forbidden'),
    404: err('amenity_not_found'),
    409: err('amenity_in_use'),
  },
});

// ─── Location endpoints ─────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/locations',
  tags: ['Locations'],
  description: 'List all locations',
  responses: {
    200: {
      description: 'List of locations',
      content: { 'application/json': { schema: z.array(LocationSchema) } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/locations/{id}',
  tags: ['Locations'],
  description: 'Get a location by ID',
  request: {
    params: z.object({ id: z.string().uuid() }),
  },
  responses: {
    200: {
      description: 'Location found',
      content: { 'application/json': { schema: LocationSchema } },
    },
    404: {
      description: 'Location not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/locations',
  tags: ['Locations'],
  description: 'Create a new location (admin only)',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: { 'application/json': { schema: LocationInputSchema } },
    },
  },
  responses: {
    201: {
      description: 'Location created',
      content: { 'application/json': { schema: LocationSchema } },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: err('Missing or invalid token'),
    403: err('Admin role required'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/locations/{id}',
  tags: ['Locations'],
  description: 'Update a location (admin only)',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      content: { 'application/json': { schema: LocationInputSchema } },
    },
  },
  responses: {
    200: {
      description: 'Location updated',
      content: { 'application/json': { schema: LocationSchema } },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    404: {
      description: 'Location not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: err('Missing or invalid token'),
    403: err('Admin role required'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/locations/{id}',
  tags: ['Locations'],
  description: 'Delete a location (admin only)',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
  },
  responses: {
    204: { description: 'Location deleted' },
    401: err('Missing or invalid token'),
    403: err('Admin role required'),
    404: {
      description: 'Location not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

// ─── Budget endpoints ───────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/budget',
  tags: ['Budget'],
  description: 'Get the current user budget',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: {
      description: 'Budget response (budget may be null if not set)',
      content: {
        'application/json': {
          schema: z.object({ budget: BudgetSchema.nullable() }),
        },
      },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/budget',
  tags: ['Budget'],
  description: 'Create or update the user budget',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({ amount: z.number().min(0.01).max(1_000_000) }),
        },
      },
    },
  },
  responses: {
    200: {
      description: 'Budget upserted',
      content: { 'application/json': { schema: BudgetSchema } },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/budget',
  tags: ['Budget'],
  description: 'Delete the user budget',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    204: { description: 'Budget deleted' },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

// ─── Housing endpoints ──────────────────────────────────────────────────────

const listingBody = (schema: typeof ListingInputSchema | typeof ListingPatchSchema) => ({
  content: { 'application/json': { schema } },
});
const listingResponse = (description: string) => ({
  description,
  content: { 'application/json': { schema: HousingSummarySchema } },
});
const page = <T extends z.ZodTypeAny>(item: T) =>
  z.object({ items: z.array(item), page: z.number().int(), page_size: z.number().int(), total: z.number().int() });
const ListingPageSchema = registry.register('ListingPage', page(HousingSummarySchema));
const listingParams = z.object({ id: z.string().uuid() });

registry.registerPath({
  method: 'get',
  path: '/api/listings/{id}',
  tags: ['Housing'],
  description:
    'Get one listing. Non-published listings are visible to the owner and admins only (404 otherwise).',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: { params: listingParams },
  responses: {
    200: listingResponse('The listing'),
    400: err('Invalid listing ID'),
    401: err('Session token invalid or expired'),
    404: err('Housing option not found'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/listings',
  tags: ['Housing'],
  description:
    'Search published listings only (for every caller), paginated and sorted. With destination, each item gets a commute estimate; sort=commute and max_commute_min need it.',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: {
    query: z.object({
      page: z.number().int().min(1).max(10000).optional(),
      page_size: z.number().int().min(1).max(100).optional(),
      sort: z.enum(LISTING_SORTS).optional(),
      city: z.string().max(100).optional().openapi({ description: 'Exact city name, case-insensitive' }),
      housing_type: z.string().optional().openapi({
        description: 'Comma-separated, any of studio, private_apartment, shared_apartment, family_apartment',
      }),
      min_rent: z.number().min(0).max(1000000).optional(),
      max_rent: z.number().min(0).max(1000000).optional(),
      max_total: z.number().min(0).max(1000000).optional().openapi({ description: 'Max rent + utilities + internet' }),
      bedrooms_min: z.number().int().min(0).max(100).optional(),
      min_size_m2: z.number().min(0).max(100000).optional(),
      available_by: z.string().optional().openapi({
        description: 'YYYY-MM-DD; listings without available_from also match',
      }),
      bbox: z.string().optional().openapi({ description: 'minLng,minLat,maxLng,maxLat' }),
      amenities: z.string().optional().openapi({ description: 'Comma-separated amenity keys; listing must have all' }),
      destination: z.string().max(100).optional().openapi({
        description: 'Destination id from GET /api/destinations; adds commute to every item',
      }),
      max_commute_min: z.number().int().min(1).max(300).optional().openapi({
        description: 'Max transit minutes to the destination; needs destination',
      }),
      within_budget: z.boolean().optional().openapi({
        description: 'true keeps listings whose total is below the session budget; needs login',
      }),
      near: z.string().optional().openapi({
        description:
          'Comma-separated, any of transport, grocery, hospital, kindergarten; keeps listings within max_nearby_m of every one',
      }),
      max_nearby_m: z.number().int().min(50).max(5000).optional().openapi({
        description: 'Radius for near, in metres; defaults to 800 and needs near',
      }),
    }),
  },
  responses: {
    200: { description: 'A page of published listings', content: { 'application/json': { schema: ListingPageSchema } } },
    400: err('Invalid page, page_size, sort or filter'),
    401: err('Session token invalid or expired, or within_budget without login'),
    404: err('Destination not found'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/listings/browse',
  tags: ['Housing'],
  description:
    'Published listings in keyset-cursor batches (for every caller). Pass next_cursor back as cursor, with the same sort and filters. Commute and nearby filters are not supported.',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: {
    query: z.object({
      sort: z.enum(BROWSE_SORTS).optional().openapi({ description: 'Defaults to newest' }),
      limit: z.number().int().min(1).max(48).optional().openapi({ description: 'Defaults to 24' }),
      cursor: z.string().optional().openapi({ description: 'next_cursor of the previous batch' }),
      city: z.string().max(100).optional(),
      housing_type: z.string().optional().openapi({ description: 'Comma-separated housing types' }),
      amenities: z.string().optional().openapi({ description: 'Comma-separated amenity keys; listing must have all' }),
      min_rent: z.number().min(0).max(1000000).optional(),
      max_rent: z.number().min(0).max(1000000).optional(),
      max_total: z.number().min(0).max(1000000).optional(),
      bedrooms_min: z.number().int().min(0).max(100).optional(),
      min_size_m2: z.number().min(0).max(100000).optional(),
      available_by: z.string().optional().openapi({ description: 'YYYY-MM-DD' }),
      within_budget: z.boolean().optional().openapi({ description: 'Needs login' }),
      bbox: z.string().optional().openapi({ description: 'minLng,minLat,maxLng,maxLat' }),
    }),
  },
  responses: {
    200: {
      description: 'One batch of published listings; next_cursor is null on the last one',
      content: {
        'application/json': {
          schema: z.object({ items: z.array(HousingSummarySchema), next_cursor: z.string().nullable(), total: z.number().int() }),
        },
      },
    },
    400: err('Invalid sort, limit, cursor or filter'),
    401: err('Session token invalid or expired, or within_budget without login'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/listings/recommended',
  tags: ['Housing'],
  description:
    'Rank published listings against the caller preferences. Only homes within max_nearby_m of every chosen service are returned, ranked by how close they are and, for a signed-in user with a budget, how it fits that budget.',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: {
    query: z.object({
      near: z.string().openapi({
        description: 'Required. Comma-separated, any of transport, grocery, hospital, kindergarten',
      }),
      max_nearby_m: z.number().int().min(50).max(5000).optional().openapi({
        description: 'Radius for near, in metres; defaults to 800',
      }),
      limit: z.number().int().min(1).max(50).optional().openapi({
        description: 'How many ranked listings to return; defaults to 6',
      }),
    }),
  },
  responses: {
    200: { description: 'Ranked listings with the preferences that produced them', content: { 'application/json': { schema: RecommendationPageSchema } } },
    400: err('Invalid near, max_nearby_m or limit'),
    401: err('Session token invalid or expired'),
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/listings',
  tags: ['Housing'],
  description: 'Create a listing (landlord or admin; created as a draft owned by the caller).',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: listingBody(ListingInputSchema) },
  responses: {
    201: listingResponse('Listing created'),
    400: err('Validation error, or unknown_amenity'),
    401: err('Missing or invalid token'),
    403: err('Landlord or admin role required'),
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/listings/{id}',
  tags: ['Housing'],
  description: 'Partially update a listing (owner or admin).',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: listingParams, body: listingBody(ListingPatchSchema) },
  responses: {
    200: listingResponse('Listing updated'),
    400: err('Validation error, or unknown_amenity'),
    401: err('Missing or invalid token'),
    403: err('Landlord or admin role required, or listing not owned by caller'),
    404: err('Housing option not found'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/listings/{id}',
  tags: ['Housing'],
  description: 'Delete a listing (owner or admin).',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: listingParams },
  responses: {
    204: { description: 'Listing deleted' },
    400: err('Invalid listing ID'),
    401: err('Missing or invalid token'),
    403: err('Landlord or admin role required, or listing not owned by caller'),
    404: err('Housing option not found'),
  },
});

for (const [action, summary, conflict] of [
  ['publish', 'draft or rented → published; sets published_at; needs ≥ 1 image', 'invalid_status_transition or listing_has_no_images'],
  ['mark-rented', 'published → rented', 'invalid_status_transition'],
  ['archive', 'draft, published or rented → archived (final)', 'invalid_status_transition'],
] as const) {
  registry.registerPath({
    method: 'post',
    path: `/api/listings/{id}/${action}`,
    tags: ['Housing'],
    description: `Listing status transition: ${summary}. Owner or admin. Other states answer 409 invalid_status_transition.`,
    security: [{ [bearerAuth.name]: [] }],
    request: { params: listingParams },
    responses: {
      200: listingResponse('The updated listing'),
      400: err('Invalid listing ID'),
      401: err('Missing or invalid token'),
      403: err('Landlord or admin role required, or listing not owned by caller'),
      404: err('Housing option not found'),
      409: err(conflict),
    },
  });
}

const imageAuthErrors = {
  401: err('Missing or invalid token'),
  403: err('Landlord or admin role required, or listing not owned by caller'),
};

registry.registerPath({
  method: 'post',
  path: '/api/listings/{id}/images',
  tags: ['Housing'],
  description: 'Upload a listing image (owner or admin). Max 20 images per listing. Allowed in every listing status.',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: listingParams,
    body: { content: { 'multipart/form-data': { schema: z.object({ file: z.any().openapi({ type: 'string', format: 'binary' }) }) } } },
  },
  responses: {
    201: { description: 'The new image', content: { 'application/json': { schema: HousingImageSchema } } },
    400: err('image_file_required, invalid_multipart or invalid listing ID'),
    ...imageAuthErrors,
    404: err('Housing option not found'),
    409: err('image_limit'),
    413: err('image_too_large'),
    415: err('unsupported_image_type'),
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/listings/{id}/images/{imageId}',
  tags: ['Housing'],
  description: 'Delete a listing image; later images move down one place (owner or admin).',
  security: [{ [bearerAuth.name]: [] }],
  request: { params: listingParams.extend({ imageId: z.string().uuid() }) },
  responses: {
    204: { description: 'Image deleted' },
    400: err('Invalid listing or image ID'),
    ...imageAuthErrors,
    404: err('Housing option not found, or image_not_found'),
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/listings/{id}/images/order',
  tags: ['Housing'],
  description: 'Reorder listing images (owner or admin). image_ids must list every image of the listing exactly once.',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: listingParams,
    body: { content: { 'application/json': { schema: z.object({ image_ids: z.array(z.string().uuid()).max(20) }) } } },
  },
  responses: {
    200: { description: 'Images in the new order', content: { 'application/json': { schema: z.array(HousingImageSchema) } } },
    400: err('invalid_image_order, bad_request or invalid listing ID'),
    ...imageAuthErrors,
    404: err('Housing option not found'),
  },
});

// ─── Health endpoint ────────────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/health',
  tags: ['Health'],
  description: 'Process and database readiness. Returns 503 when the database is unreachable.',
  responses: {
    200: {
      description: 'Service and database are ready',
      content: { 'application/json': { schema: HealthSchema } },
    },
    503: {
      description: 'Service is running but the database is unavailable',
      content: { 'application/json': { schema: HealthSchema } },
    },
  },
});

// ─── Destination endpoints ──────────────────────────────────────────────────

registry.registerPath({
  method: 'get',
  path: '/api/destinations',
  tags: ['Destinations'],
  description: 'List the fixed campus catalogue used by the distance endpoint',
  responses: {
    200: {
      description: 'Known destinations',
      content: {
        'application/json': {
          schema: z.object({ destinations: z.array(DestinationSchema) }),
        },
      },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/distance',
  tags: ['Destinations'],
  description:
    'Estimate the straight-line distance and travel times from a point or a stored housing option. Non-published listings are visible to the owner and admins only.',
  security: [{ [bearerAuth.name]: [] }, {}],
  request: {
    query: z.object({
      destination_latitude: z.number().min(-90).max(90).optional(),
      destination_longitude: z.number().min(-180).max(180).optional(),
      destination_name: z.string().max(150).optional(),
      latitude: z
        .number()
        .min(-90)
        .max(90)
        .optional()
        .openapi({ description: 'Origin latitude; requires longitude' }),
      longitude: z
        .number()
        .min(-180)
        .max(180)
        .optional()
        .openapi({ description: 'Origin longitude; requires latitude' }),
      housing_id: z
        .string()
        .uuid()
        .optional()
        .openapi({ description: 'Use the stored location of this housing option as the origin' }),
      destination: z
        .string()
        .optional()
        .openapi({ description: 'Return one destination; omit for all destinations, nearest first' }),
    }),
  },
  responses: {
    200: {
      description: 'Distance and heuristic travel times',
      content: { 'application/json': { schema: DistanceResponseSchema } },
    },
    400: {
      description: 'Invalid origin or coordinates',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: err('Session token invalid or expired'),
    404: {
      description: 'Destination or housing option not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

// ─── Account endpoint ────────────────────────────────────────────────────────

registry.registerPath({
  method: 'patch',
  path: '/api/account',
  tags: ['Authentication'],
  description: "Update the current user's name and/or phone",
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: { 'application/json': { schema: z.object({ name: z.string().optional(), phone: z.string().nullable().optional() }) } },
    },
  },
  responses: {
    200: {
      description: 'Updated user',
      content: { 'application/json': { schema: UserSchema } },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'put',
  path: '/api/account/avatar',
  tags: ['Authentication'],
  description: "Upload or replace the current user's avatar",
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: {
        'multipart/form-data': {
          schema: z.object({ file: z.any().openapi({ type: 'string', format: 'binary' }) }),
        },
      },
    },
  },
  responses: {
    200: { description: 'Updated user', content: { 'application/json': { schema: UserSchema } } },
    400: { description: 'Missing file or invalid multipart body', content: { 'application/json': { schema: ErrorSchema } } },
    401: { description: 'Unauthorized', content: { 'application/json': { schema: ErrorSchema } } },
    404: { description: 'User was not found (not_found)', content: { 'application/json': { schema: ErrorSchema } } },
    413: { description: 'Image too large', content: { 'application/json': { schema: ErrorSchema } } },
    415: { description: 'Unsupported image type', content: { 'application/json': { schema: ErrorSchema } } },
  },
});

// ─── Admin endpoints ─────────────────────────────────────────────────────────

registry.registerPath({
  method: 'patch',
  path: '/api/admin/users/{id}/role',
  tags: ['Admin'],
  description: "Change a user's role and end all of their sessions (admin only)",
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      content: { 'application/json': { schema: z.object({ role: z.enum(['tenant', 'landlord', 'admin']) }) } },
    },
  },
  responses: {
    200: {
      description: 'Updated user',
      content: { 'application/json': { schema: UserSchema } },
    },
    400: {
      description: 'Invalid role',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    403: {
      description: 'Not an admin (forbidden) or own role (cannot_change_own_role)',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    404: {
      description: 'user_not_found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

// ─── Users endpoints ─────────────────────────────────────────────────────────

const userPageQuery = z.object({
  page: z.number().int().min(1).max(10000).optional(),
  page_size: z.number().int().min(1).max(100).optional(),
});

registry.registerPath({
  method: 'get',
  path: '/api/users/{id}',
  tags: ['Users'],
  description: 'Public profile (no email or phone). listing_count counts published listings.',
  request: { params: z.object({ id: z.string().uuid() }) },
  responses: {
    200: { description: 'The public profile', content: { 'application/json': { schema: PublicUserSchema } } },
    400: err('Invalid user id'),
    404: err('User not found (user_not_found)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/users/{id}/listings',
  tags: ['Users'],
  description: "A user's published listings, paginated.",
  security: [{ [bearerAuth.name]: [] }, {}],
  request: { params: z.object({ id: z.string().uuid() }), query: userPageQuery },
  responses: {
    200: { description: 'A page of listings', content: { 'application/json': { schema: ListingPageSchema } } },
    400: err('Invalid user id, page or page_size'),
    401: err('Invalid bearer token'),
    404: err('User not found (user_not_found)'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/me/listings',
  tags: ['Users'],
  description: "The caller's own listings in every status (landlord or admin), optional ?status= filter.",
  security: [{ [bearerAuth.name]: [] }],
  request: {
    query: userPageQuery.extend({ status: z.enum(['draft', 'published', 'rented', 'archived']).optional() }),
  },
  responses: {
    200: { description: 'A page of listings', content: { 'application/json': { schema: ListingPageSchema } } },
    400: err('Invalid status, page or page_size'),
    401: err('Unauthorized'),
    403: err('Not a landlord or admin'),
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/me/listings/stats',
  tags: ['Users'],
  description: "Interest counts for every listing the caller owns, in any status (landlord or admin). Enquiries are the caller's non-hidden conversations about the listing.",
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: { description: 'One entry per own listing, zeros included', content: { 'application/json': { schema: z.object({
      items: z.array(z.object({
        listing_id: z.string().uuid(), saves: z.number().int().nonnegative(),
        enquiries: z.number().int().nonnegative(), unread_enquiries: z.number().int().nonnegative(),
      })),
    }) } } },
    401: err('Unauthorized'),
    403: err('Not a landlord or admin'),
  },
});

registry.registerPath({
  method: 'get', path: '/api/admin/listings', tags: ['Housing'],
  description: 'Admin only: listings from all owners in every status, newest first.',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: userPageQuery.extend({ status: z.enum(['draft', 'published', 'rented', 'archived']).optional() }) },
  responses: {
    200: { description: 'A page of listings', content: { 'application/json': { schema: ListingPageSchema } } },
    400: err('Invalid status or pagination'), 401: err('Unauthorized'), 403: err('Admin access required'),
  },
});

registry.registerPath({
  method: 'put', path: '/api/account/password', tags: ['Authentication'],
  description: 'Change the current user password after verifying the current password. Other sessions are revoked; this session remains signed in.',
  security: [{ [bearerAuth.name]: [] }],
  request: { body: { required: true, content: { 'application/json': { schema: z.object({
    current_password: z.string().min(1).max(128), new_password: z.string().min(8).max(128),
  }) } } } },
  responses: {
    204: { description: 'Password changed' }, 400: err('Invalid input or incorrect current password'),
    401: err('Unauthorized'), 409: err('Password changed concurrently; retry'),
  },
});

// ─── Favorites endpoints ─────────────────────────────────────────────────────

const savedPageQuery = z.object({
  page: z.number().int().min(1).max(10000).optional(),
  page_size: z.number().int().min(1).max(100).optional(),
});

registry.registerPath({
  method: 'get',
  path: '/api/favorites',
  tags: ['Favorites'],
  description:
    'List the current user saved housing options as budget summaries, newest saved first. Rented listings are shown; archived listings and other owners drafts are hidden.',
  security: [{ [bearerAuth.name]: [] }],
  request: { query: savedPageQuery },
  responses: {
    200: {
      description: 'A page of saved housing options',
      content: { 'application/json': { schema: ListingPageSchema } },
    },
    400: err('Invalid page or page_size'),
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/favorites/ids',
  tags: ['Favorites'],
  description: 'List the ids of the current user saved housing options',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: {
      description: 'Saved housing option ids',
      content: { 'application/json': { schema: FavoriteIdsSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/favorites',
  tags: ['Favorites'],
  description: 'Save a housing option for the current user',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: {
        'application/json': {
          schema: z.object({ housing_id: z.string().uuid() }),
        },
      },
    },
  },
  responses: {
    204: { description: 'Saved' },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    404: err('Housing option not found'),
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/favorites/{housingId}',
  tags: ['Favorites'],
  description: 'Remove a housing option from the current user saved list',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ housingId: z.string().uuid() }),
  },
  responses: {
    204: { description: 'Removed' },
    404: {
      description: 'Not saved',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

// ─── Collections endpoints ───────────────────────────────────────────────────

const collectionOptionsResponse = z.object({ collections: z.array(CollectionSchema) });

registry.registerPath({
  method: 'get',
  path: '/api/collections',
  tags: ['Collections'],
  description: 'List the current user collections with item counts',
  security: [{ [bearerAuth.name]: [] }],
  responses: {
    200: {
      description: 'Collections',
      content: { 'application/json': { schema: collectionOptionsResponse } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/collections',
  tags: ['Collections'],
  description: 'Create a collection',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    body: {
      content: { 'application/json': { schema: CollectionInputSchema } },
    },
  },
  responses: {
    201: {
      description: 'Collection created',
      content: { 'application/json': { schema: CollectionSchema } },
    },
    400: {
      description: 'Validation error',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'patch',
  path: '/api/collections/{id}',
  tags: ['Collections'],
  description: 'Rename a collection',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      content: { 'application/json': { schema: CollectionInputSchema } },
    },
  },
  responses: {
    200: {
      description: 'Collection renamed',
      content: { 'application/json': { schema: CollectionSchema } },
    },
    404: {
      description: 'Collection not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/collections/{id}',
  tags: ['Collections'],
  description: 'Delete a collection (and its item associations)',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
  },
  responses: {
    204: { description: 'Collection deleted' },
    404: {
      description: 'Collection not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'get',
  path: '/api/collections/{id}/items',
  tags: ['Collections'],
  description:
    'List the housing options in a collection, newest added first. Rented listings are shown; archived listings and other owners drafts are hidden.',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    query: savedPageQuery,
  },
  responses: {
    200: {
      description: 'A page of collection housing options',
      content: { 'application/json': { schema: ListingPageSchema } },
    },
    400: err('Invalid page or page_size'),
    404: {
      description: 'Collection not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'post',
  path: '/api/collections/{id}/items',
  tags: ['Collections'],
  description: 'Add a housing option to a collection',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid() }),
    body: {
      content: {
        'application/json': { schema: z.object({ housing_id: z.string().uuid() }) },
      },
    },
  },
  responses: {
    204: { description: 'Added' },
    404: {
      description: 'Collection or housing option not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

registry.registerPath({
  method: 'delete',
  path: '/api/collections/{id}/items/{housingId}',
  tags: ['Collections'],
  description: 'Remove a housing option from a collection',
  security: [{ [bearerAuth.name]: [] }],
  request: {
    params: z.object({ id: z.string().uuid(), housingId: z.string().uuid() }),
  },
  responses: {
    204: { description: 'Removed' },
    404: {
      description: 'Collection or item not found',
      content: { 'application/json': { schema: ErrorSchema } },
    },
    401: {
      description: 'Unauthorized',
      content: { 'application/json': { schema: ErrorSchema } },
    },
  },
});

const PrivateMessageSchema = z.object({
  id: z.string().uuid(), conversation_id: z.string().uuid(), sender_id: z.string().uuid(),
  content: z.string(), created_at: z.string(),
});
const PrivateConversationSchema = z.object({
  id: z.string().uuid(), recipient: z.object({ id: z.string().uuid(), name: z.string() }),
  listing_id: z.string().uuid().nullable(), listing_name: z.string().nullable(), last_message: z.string().nullable(),
  updated_at: z.string(), unread_count: z.number().int().min(0),
});
const messageSecurity = [{ [bearerAuth.name]: [] }];
const conversationParams = z.object({ id: z.string().uuid() });
const recipientId = z.string().uuid();
const recipientEmail = z.string().email().max(254);
const inquiryInput = z.union([
  z.object({ listing_id: z.string().uuid() }).strict(),
  z.object({ listing_id: z.string().uuid(), recipient_id: recipientId }).strict(),
  z.object({ listing_id: z.string().uuid(), recipient_email: recipientEmail }).strict(),
  z.object({ recipient_id: recipientId }).strict(),
  z.object({ recipient_email: recipientEmail }).strict(),
]);
const messageErrors = { 400: err('Invalid input'), 401: err('Sign in required'), 404: err('Conversation or recipient not found'), 503: err('Messaging unavailable') };
registry.registerPath({ method: 'get', path: '/api/messages/unread-count', tags: ['Messages'], security: messageSecurity,
  responses: { ...messageErrors, 200: { description: 'Total unread incoming messages across all conversations', content: { 'application/json': { schema: z.object({ count: z.number().int().nonnegative() }) } } } },
});
registry.registerPath({ method: 'get', path: '/api/messages/conversations', tags: ['Messages'],
  description: 'Only the signed-in user conversations, newest activity first. Unread counts exclude messages already marked read.', security: messageSecurity,
  request: { query: userPageQuery }, responses: { ...messageErrors, 200: { description: 'Conversation page', content: { 'application/json': { schema: z.object({ items: z.array(PrivateConversationSchema), total: z.number(), page: z.number(), page_size: z.number() }) } } } },
});
registry.registerPath({ method: 'post', path: '/api/messages/conversations', tags: ['Messages'],
  description: 'Start or reuse a private conversation. Supply listing_id to contact its visible listing owner, optionally with one matching legacy recipient ID or email; direct conversations require exactly one recipient ID or email.', security: messageSecurity,
  request: { body: { required: true, content: { 'application/json': { schema: inquiryInput } } } },
  responses: { ...messageErrors, 400: err('Invalid input, self_inquiry, or recipient_mismatch'), 404: err('Listing is missing or invisible, or recipient was not found'), 409: err('listing_owner_missing: the visible listing has no owner'), 201: { description: 'Conversation', content: { 'application/json': { schema: PrivateConversationSchema } } } },
});
registry.registerPath({ method: 'delete', path: '/api/messages/conversations/{id}', tags: ['Messages'], security: messageSecurity,
  description: 'Hide the conversation from the caller inbox only and clear existing unread messages. Other participant history is preserved. A new message restores it to both inboxes.', request: { params: conversationParams },
  responses: { ...messageErrors, 204: { description: 'Conversation hidden' } },
});
registry.registerPath({ method: 'get', path: '/api/messages/conversations/{id}', tags: ['Messages'], security: messageSecurity,
  description: 'Participant-only metadata. Other users, including admins, receive 404.', request: { params: conversationParams },
  responses: { ...messageErrors, 200: { description: 'Conversation', content: { 'application/json': { schema: PrivateConversationSchema } } } },
});
registry.registerPath({ method: 'get', path: '/api/messages/conversations/{id}/messages', tags: ['Messages'], security: messageSecurity,
  description: 'Latest 50 messages in chronological order. Use the oldest returned ID as before to load older history.',
  request: { params: conversationParams, query: z.object({ before: z.string().uuid().optional() }) },
  responses: { ...messageErrors, 200: { description: 'Messages', content: { 'application/json': { schema: z.object({ items: z.array(PrivateMessageSchema), has_more: z.boolean() }) } } } },
});
registry.registerPath({ method: 'post', path: '/api/messages/conversations/{id}/messages', tags: ['Messages'], security: messageSecurity,
  description: 'Send as the authenticated participant. Reusing client_id returns the original message without duplication.',
  request: { params: conversationParams, body: { required: true, content: { 'application/json': { schema: SendMessage } } } },
  responses: { ...messageErrors, 201: { description: 'Persisted message', content: { 'application/json': { schema: PrivateMessageSchema } } } },
});
registry.registerPath({ method: 'post', path: '/api/messages/conversations/{id}/read', tags: ['Messages'], security: messageSecurity,
  description: 'Mark messages read up to a displayed message; never marks later arrivals read.',
  request: { params: conversationParams, body: { required: true, content: { 'application/json': { schema: ReadMessage } } } },
  responses: { ...messageErrors, 204: { description: 'Read marker saved' } },
});
registry.registerPath({ method: 'get', path: '/api/destinations/search', tags: ['Destinations'],
  description: 'Explicit address/place search via Photon with a Tampere bias, server-side caching and throttling. Returns at most five results; not an autocomplete endpoint.',
  request: { query: z.object({ q: z.string().min(3).max(150) }) },
  responses: { 200: { description: 'Destinations', content: { 'application/json': { schema: z.object({ destinations: z.array(DestinationSchema) }) } } }, 400: err('Invalid query'), 503: err('Search provider unavailable') },
});

// ─── Generate document ──────────────────────────────────────────────────────

registerSocialOpenApi(registry);
const generator = new OpenApiGeneratorV3(registry.definitions);

export const openApiDocument = generator.generateDocument({
  openapi: '3.0.0',
  info: {
    title: 'Housing Budget API',
    version: '1.0.0',
    description: 'API for housing, locations, budgets, user sessions, and campus distances',
  },
  tags: [
    { name: 'Authentication', description: 'User registration, login, logout, and session' },
    { name: 'Locations', description: 'Location management' },
    { name: 'Budget', description: 'User budget management' },
    { name: 'Housing', description: 'Housing option management with budget summaries' },
    { name: 'Favorites', description: 'Saved housing options per user' },
    { name: 'Collections', description: 'User-defined groups of saved housing options' },
    { name: 'Destinations', description: 'Campus catalogue and straight-line distance estimates' },
    { name: 'Messages', description: 'Private participant-only conversations' },
    { name: 'Community', description: 'Groups, memberships, posts and comments' },
    { name: 'Health', description: 'Process and database readiness' },
  ],
});
