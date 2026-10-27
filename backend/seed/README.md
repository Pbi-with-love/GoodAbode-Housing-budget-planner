# Tampere demo seed data

`tampere.sql` adds two demo users with monthly budgets, six fictional Tampere
housing listings, six addresses, listing photos, and amenities. Locations cover
Tammela, Kaleva, Hervanta, Pyynikki, and Hatanpää. Housing types use the values
accepted by migration `0003_add_housingtype.sql`.

The listings are fictional examples, not verified offers or exact property
addresses. Their coordinates are approximate neighbourhood points. Photos are
remote Unsplash URLs and require internet access to load.

## Apply

Run migrations first, then apply this seed manually against a local or
non-production database:

```bash
psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f backend/seed/tampere.sql
```

The seed is transactional and safe to run repeatedly for its fixed demo IDs.
It creates or updates only the records identified by those IDs and the
associated demo budget rows; it does not clear unrelated data. Do not run it
against production.

## Demo login

Both accounts use the password `TampereDemo2026!`:

- `demo@tampere.local`
- `student@tampere.local`

The seed includes valid Argon2id password hashes, so these accounts can log in
through the existing authentication endpoint.
