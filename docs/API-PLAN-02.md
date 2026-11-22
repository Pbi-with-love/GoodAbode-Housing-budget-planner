# Housing Budget API — v2 API Plan

Goal: turn the budget-comparison app into a listing platform. Add user roles, listing ownership and status, an amenity catalogue, and image uploads stored on the VM. `housing_options` stays as the listing table (no properties/listings split).

## 1. Conventions (all v2 endpoints)

- Current user comes **only** from the session token in `Authorization: Bearer <token>`. Never from query/body. Remove every `user_id` param.
- IDs in the path: `/api/listings/{id}`, never `?id=`.
- Lists are paginated: `?page=1&page_size=20` (max 100) → `{ items, page, page_size, total }`.
- Errors: `{ error: string, code: string }`, e.g. `{ "error": "Listing not found", "code": "listing_not_found" }`.
- Status codes: `401` not logged in · `403` logged in, not allowed · `404` missing **or** someone else's non-published listing (don't leak existence) · `409` conflict / invalid state transition.
- Image URLs are built at response time: `MEDIA_BASE_URL + "/" + storage_key + "-{size}.webp"`. Never store URLs.

Reusable wrapper:

```ts
const page = <T extends z.ZodTypeAny>(item: T) => z.object({
  items: z.array(item),
  page: z.number().int(),
  page_size: z.number().int(),
  total: z.number().int(),
});
```

## 2. Breaking changes vs v1

| v1 | Problem | v2 |
| --- | --- | --- |
| `POST/PUT/DELETE /api/housing-option` | No auth | `/api/listings/{id}`, owner or admin only |
| `POST/PUT/DELETE /api/locations` | No auth | Landlord/admin only; locations normally created inside listing body |
| `?user_id=` on housing endpoints | Anyone can read anyone's budget status | Budget enrichment from session user; anonymous → `budget_status: no_budget` |
| `GET /api/housing-option?id=` | ID in query | `GET /api/listings/{id}` |
| `GET /api/housing-option` | No pagination | `GET /api/listings` with filters + `page()` |
| `PUT /api/housing-option` (id in body) | Full replace | `PATCH /api/listings/{id}` partial update |
| `amenities: string[]` input | Free text → duplicates | `amenity_ids: uuid[]` validated against catalogue |
| `images: string[]` input (URLs) | Unvalidated client URLs | Removed; use upload endpoint |
| `HousingImage.image_url` | Full URL | `urls: { thumb, medium, large }` |
| Favorites / collection items `{ options }` | Unpaginated | `page(Listing)` |

Keep v1 housing paths as deprecated aliases for one release with a `Deprecation` response header.

## 3. Authentication and sessions

Mechanism: opaque session tokens (not JWT), stored hashed in `auth_sessions`.

Lifecycle:
1. **Register/login** → generate `crypto.randomBytes(32)`; store `sha256(token)` in `auth_sessions.token_hash` with `expires_at = now + 30 days`; return the raw token once as `access_token`.
2. **Every request** → middleware hashes the bearer token, finds a session with `expires_at > now()`, joins `users`, sets `req.user = { id, name, email, role }` and `req.sessionId`. No token → anonymous; invalid/expired token → `401 session_invalid`.
3. **Sliding renewal** → if less than 7 days remain, extend `expires_at` to now + 30 days.
4. **End** → logout deletes the current session; password change or admin lock deletes all of the user's sessions; expired sessions are rejected by the query.
5. **Cleanup** → daily job `DELETE FROM auth_sessions WHERE expires_at < now()`.

Because role is read from the DB on every request, role changes and account locks take effect immediately.

Optional: `GET /api/sessions` (list devices) and `DELETE /api/sessions/{id}` (log out one device). For a browser frontend, prefer an `httpOnly; Secure; SameSite=Lax` cookie over localStorage, plus CSRF protection on writes.

## 4. Users and permissions

Roles: `tenant` (default), `landlord`, `admin`. User chooses tenant or landlord at registration; only an admin grants `admin`.

| Action | Anonymous | Tenant | Landlord | Admin |
| --- | --- | --- | --- | --- |
| Search / view published listings | ✓ | ✓ | ✓ | ✓ |
| View draft / rented / archived listing | — | — | own | ✓ |
| Create listing | — | — | ✓ | ✓ |
| Edit, publish, mark-rented, archive, delete listing | — | — | own | ✓ |
| Upload / delete / reorder images | — | — | own | ✓ |
| Budget, favorites, collections | — | ✓ | ✓ | ✓ |
| Manage amenity catalogue | — | — | — | ✓ |
| Change a user's role | — | — | — | ✓ |

Middlewares: `requireAuth`, `requireRole(...roles)`, `requireListingOwner` (passes if `listing.owner_id === req.user.id` or admin).

```ts
const UserSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  email: z.string().email(),
  role: z.enum(['tenant', 'landlord', 'admin']),
  phone: z.string().nullable(),
  avatar_url: z.string().nullable(),   // built from avatar_key
  created_at: z.string(),
});

const PublicUserSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  avatar_url: z.string().nullable(),
  listing_count: z.number().int(),
});
```

| Method | Path | Auth | Change | Notes |
| --- | --- | --- | --- | --- |
| POST | `/api/auth/register` | — | changed | Body adds optional `role: 'tenant' \| 'landlord'` |
| POST | `/api/auth/login` | — | same | Returns `AuthSession` |
| POST | `/api/auth/logout` | user | same | Deletes current session |
| GET | `/api/session` | user | changed | Returns `User` with `role`, `phone`, `avatar_url` |
| PATCH | `/api/account` | user | changed | Body `{ name?, phone? }` |
| PUT | `/api/account/avatar` | user | new | Multipart, same image pipeline |
| GET | `/api/users/{id}` | — | new | `PublicUser` (no email/phone) |
| GET | `/api/users/{id}/listings` | — | new | That user's published listings, paginated |
| GET | `/api/me/listings` | landlord | new | Own listings, all statuses, `?status=` filter |
| PATCH | `/api/admin/users/{id}/role` | admin | new | Body `{ role }` |

## 5. Listings

`/api/listings` replaces `/api/housing-option`. Response keeps v1 budget enrichment and commute, adds owner/status fields. v1 `status` (budget) is renamed `budget_status`.

```ts
const ListingSchema = z.object({
  id: z.string().uuid(),
  name: z.string(),
  owner: PublicUserSchema.nullable(),
  status: z.enum(['draft', 'published', 'rented', 'archived']),
  location: LocationSchema,
  rent: z.number(),
  utilities: z.number(),
  internet: z.number(),
  deposit: z.number().nullable(),
  available_from: z.string().nullable(),          // YYYY-MM-DD
  bedrooms: z.number().int(),
  bathrooms: z.number().int(),
  size_m2: z.number(),
  description: z.string().nullable(),
  housing_type: z.enum(['studio', 'private_apartment', 'shared_apartment', 'family_apartment']),
  images: z.array(ListingImageSchema),
  amenities: z.array(AmenitySchema),
  published_at: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
  // computed
  total: z.number(),
  cost_per_m2: z.number(),
  budget_status: z.enum(['no_budget', 'within', 'over']),
  remaining: z.number().optional(),
  over_by: z.number().optional(),
  commute: CommuteSchema.optional(),              // only when ?destination= is set
});

const ListingInputSchema = z.object({
  name: z.string().min(1).max(120),
  location: LocationInputSchema,
  rent: z.number().positive(),
  utilities: z.number().min(0).default(0),
  internet: z.number().min(0).default(0),
  deposit: z.number().min(0).nullable().optional(),
  available_from: z.string().date().nullable().optional(),
  bedrooms: z.number().int().min(0),
  bathrooms: z.number().int().min(0),
  size_m2: z.number().positive(),
  description: z.string().max(5000).nullable().optional(),
  housing_type: z.enum(['studio', 'private_apartment', 'shared_apartment', 'family_apartment']),
  amenity_ids: z.array(z.string().uuid()).optional(),
});

const ListingPatchSchema = ListingInputSchema.partial();
```

| Method | Path | Auth | Response | Notes |
| --- | --- | --- | --- | --- |
| GET | `/api/listings` | — | `page(Listing)` | Published only; filters below |
| GET | `/api/listings/{id}` | — | `Listing` | Non-published visible to owner/admin only |
| POST | `/api/listings` | landlord | `201 Listing` | Created as `draft`, `owner_id` = session user |
| PATCH | `/api/listings/{id}` | owner | `Listing` | Partial; `amenity_ids` replaces the whole set |
| DELETE | `/api/listings/{id}` | owner | `204` | Also deletes image files |
| POST | `/api/listings/{id}/publish` | owner | `Listing` | Requires ≥ 1 image; sets `published_at` |
| POST | `/api/listings/{id}/mark-rented` | owner | `Listing` | Hidden from search, still visible in favorites |
| POST | `/api/listings/{id}/archive` | owner | `Listing` | Hidden everywhere except owner/admin |

Status transitions (anything else → `409 invalid_status_transition`):

| From | Action | To |
| --- | --- | --- |
| draft | publish | published |
| published | mark-rented | rented |
| rented | publish (relist) | published |
| draft / published / rented | archive | archived |
| archived | — | final (no transitions) |

Search params for `GET /api/listings`:

| Param | Example | Behaviour |
| --- | --- | --- |
| `city` | `Helsinki` | Case-insensitive |
| `housing_type` | `studio,private_apartment` | Any of |
| `min_rent`, `max_rent` | `400`, `900` | On `rent`, EUR/month |
| `max_total` | `1000` | On rent + utilities + internet |
| `bedrooms_min` | `1` | |
| `min_size_m2` | `25` | |
| `available_by` | `2027-01-01` | `available_from <=` value |
| `amenities` | `wifi,sauna` | Amenity keys, must have **all** |
| `bbox` | `24.8,60.1,25.1,60.3` | minLng,minLat,maxLng,maxLat |
| `destination` | `aalto-otaniemi` | Adds `commute` per item |
| `max_commute_min` | `30` | Needs `destination`; transit minutes |
| `within_budget` | `true` | Needs login; `budget_status = within` |
| `sort` | `newest` | `newest` (default), `price_asc`, `price_desc`, `size_desc`, `commute` |
| `page`, `page_size` | `1`, `20` | `page_size` max 100 |

Unchanged in shape but switched to listings + pagination: `GET /api/favorites`, `GET /api/favorites/ids`, `POST /api/favorites`, `DELETE /api/favorites/{housingId}`, collections CRUD, `GET/POST/DELETE /api/collections/{id}/items...`. `GET /api/distance?housing_id=` keeps working against listings.

## 6. Amenities

`key` = stable machine id (URL filters, icons, translations); `name` = display label, freely editable.

```ts
const AmenitySchema = z.object({
  id: z.string().uuid(),
  key: z.string().regex(/^[a-z0-9_]+$/),   // 'wifi', 'sauna', 'washing_machine'
  name: z.string(),
  category: z.enum(['basic', 'kitchen', 'building', 'outdoor', 'safety']),
  icon: z.string().nullable(),
});
const AmenityInputSchema = AmenitySchema.omit({ id: true });
```

| Method | Path | Auth | Notes |
| --- | --- | --- | --- |
| GET | `/api/amenities` | — | Full catalogue; `Cache-Control: max-age=3600` |
| POST | `/api/amenities` | admin | `409` on duplicate `key` |
| PATCH | `/api/amenities/{id}` | admin | `key` immutable |
| DELETE | `/api/amenities/{id}` | admin | `409` if still used by a listing |

Rules: every `amenity_ids` entry must exist → else `400 unknown_amenity`. Replacing the set = delete + insert in one transaction. All-of filter:

```sql
SELECT ha.housing_id
FROM housing_amenities ha
JOIN amenities a ON a.id = ha.amenity_id
WHERE a.key = ANY($1)
GROUP BY ha.housing_id
HAVING COUNT(*) = cardinality($1);
```

## 7. Images (stored on the VM)

Upload through the API → re-encode → write to a dedicated disk → Nginx serves `/media/`. Node never serves image bytes.

Upload pipeline:
1. Size ≤ 10 MB → else `413`; ≤ 20 images per listing → else `409 image_limit`.
2. Real type via magic bytes (`file-type`): JPEG, PNG, WebP, HEIC → else `415`.
3. `sharp`: auto-rotate, strip EXIF (GPS privacy), output WebP at 320 / 1024 / 1920 px wide.
4. Write `MEDIA_ROOT/listings/{listing_id}/{image_uuid}-{thumb|medium|large}.webp`.
5. Insert `housing_images` row: `storage_key = listings/{listing_id}/{image_uuid}`, width, height, size_bytes, `display_order = max + 1`.
6. DB insert fails → delete the written files.

```ts
const ListingImageSchema = z.object({
  id: z.string().uuid(),
  urls: z.object({ thumb: z.string(), medium: z.string(), large: z.string() }),
  width: z.number().int(),
  height: z.number().int(),
  display_order: z.number().int(),   // 0 = cover
});
```

| Method | Path | Auth | Body | Response |
| --- | --- | --- | --- | --- |
| POST | `/api/listings/{id}/images` | owner | `multipart/form-data`, field `file` | `201 ListingImage` |
| DELETE | `/api/listings/{id}/images/{imageId}` | owner | — | `204`, removes row + 3 files |
| PUT | `/api/listings/{id}/images/order` | owner | `{ image_ids: uuid[] }` (every image exactly once) | `200 ListingImage[]` |

OpenAPI multipart body:

```ts
body: { content: { 'multipart/form-data': {
  schema: z.object({ file: z.any().openapi({ type: 'string', format: 'binary' }) }),
} } },
```

Storage abstraction (swap to S3/R2/MinIO later without touching handlers):

```ts
interface StorageDriver {
  put(key: string, data: Buffer, contentType: string): Promise<void>;
  delete(key: string): Promise<void>;
  publicUrl(key: string): string;
}
// v2 implementation: LocalDiskStorage (fs.promises under MEDIA_ROOT)
```

Nginx:

```nginx
client_max_body_size 12m;

location /media/ {
    alias /srv/media/;
    expires 30d;
    add_header Cache-Control "public, immutable";
    add_header X-Content-Type-Options nosniff;
    limit_except GET HEAD { deny all; }
}
```

Ops: `/srv/media` on a separate disk or Docker volume · nightly off-VM backup (`restic`/`rsync`) · weekly job deletes orphan files (no DB row) older than 24 h · env `MEDIA_ROOT=/srv/media`, `MEDIA_BASE_URL=https://<domain>/media`.

## 8. Rollout

Phase 1 first (everything depends on ownership). Phase 2 next. Phases 3 and 4 can run in parallel after phase 2.

**Phase 1 — Security and roles**
- [ ] `requireAuth`, `requireRole`, `requireListingOwner`
- [ ] Lock v1 write endpoints (housing, locations) behind auth
- [ ] Budget enrichment from session; drop `user_id` param
- [ ] `role` on register and `/api/session`; session sliding renewal + cleanup job

**Phase 2 — Listings**
- [ ] `/api/listings` CRUD (path ids, `PATCH`)
- [ ] publish / mark-rented / archive with `409` on invalid transitions
- [ ] Search filters, sort, pagination
- [ ] `page()` on favorites and collection items
- [ ] `/api/me/listings`, `/api/users/{id}`, `/api/users/{id}/listings`
- [ ] v1 housing paths as deprecated aliases

**Phase 3 — Amenities**
- [ ] `GET /api/amenities` + admin CRUD
- [ ] `amenity_ids` validation, all-of filter

**Phase 4 — Images**
- [ ] `StorageDriver` + `LocalDiskStorage`, `sharp` pipeline, EXIF strip
- [ ] Upload / delete / reorder endpoints; publish requires ≥ 1 image
- [ ] Nginx `/media`, separate disk, backups, orphan cleanup
- [ ] Avatar upload reuses the pipeline

## 9. Open questions

- Can a tenant self-upgrade to landlord, or does an admin approve?
- Is archive final, or can archived listings be restored?
- Max images per listing (20 assumed).