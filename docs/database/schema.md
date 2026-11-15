# Database schema (ER diagram)

Read from the live Supabase database on 2026-11-11, not from the migration
files. The diagram is Mermaid, so GitLab and VS Code render it directly.

SQLx's bookkeeping table `_sqlx_migrations` is left out: it is a leftover from
the earlier Rust backend and no application code reads it.

```mermaid
erDiagram
    users ||--o| monthly_budgets : "has one"
    users ||--o{ auth_sessions : "logs in with"
    users ||--o{ saved_housings : "favorites"
    users ||--o{ collections : "owns"
    collections ||--o{ collection_items : "contains"
    housing_options ||--o{ collection_items : "is listed in"
    housing_options ||--o{ saved_housings : "is saved as"
    housing_options ||--o{ housing_images : "has"
    housing_options ||--o{ housing_amenities : "offers"
    amenities ||--o{ housing_amenities : "is offered by"
    locations ||--o{ housing_options : "hosts"

    users {
        uuid id PK
        text name
        text email UK
        text password_hash
        timestamptz created_at
        timestamptz updated_at
    }

    auth_sessions {
        uuid id PK
        uuid user_id FK
        text token_hash UK
        timestamptz expires_at
        timestamptz created_at
    }

    monthly_budgets {
        uuid id PK
        uuid user_id FK, UK "one budget per user"
        numeric amount "0 or more"
        timestamptz created_at
        timestamptz updated_at
    }

    locations {
        uuid id PK
        text address
        text city
        text postal_code
        text country
        numeric latitude "-90 to 90"
        numeric longitude "-180 to 180"
        timestamptz created_at
        timestamptz updated_at
    }

    housing_options {
        uuid id PK
        uuid location_id FK
        text name
        numeric rent "0 or more"
        numeric utilities "0 or more, default 0"
        numeric internet "0 or more, default 0"
        int bedrooms "0 or more"
        int bathrooms "0 or more"
        numeric size_m2 "above 0"
        text description "nullable"
        text housing_type "studio, private_apartment, shared_apartment, family_apartment"
        timestamptz created_at
        timestamptz updated_at
    }

    housing_images {
        uuid id PK
        uuid housing_id FK
        text storage_key "listings/{housing_id}/{image_id}, URLs are built from it"
        int width "nullable"
        int height "nullable"
        int size_bytes "nullable"
        int display_order "0 or more, default 0"
        timestamptz created_at
        timestamptz updated_at
    }

    amenities {
        uuid id PK
        text name UK
        timestamptz created_at
        timestamptz updated_at
    }

    housing_amenities {
        uuid housing_id PK, FK
        uuid amenity_id PK, FK
        timestamptz created_at
    }

    saved_housings {
        uuid id PK
        uuid user_id FK "unique with housing_id"
        uuid housing_id FK "unique with user_id"
        timestamptz created_at
    }

    collections {
        uuid id PK
        uuid user_id FK
        text name
        timestamptz created_at
        timestamptz updated_at
    }

    collection_items {
        uuid collection_id PK, FK
        uuid housing_id PK, FK
        timestamptz created_at
    }
```

## What happens on delete

| When you delete | The database also deletes |
| --- | --- |
| A user | Their sessions, budget, favorites and collections (and the items in those collections) |
| A housing option | Its images, amenity links, favorites and collection items |
| A collection | Its items |
| An amenity | Its links to housing options |
| A location | Nothing: the delete is refused while any housing option still uses it |

## Notes

- Every column is `NOT NULL` except `housing_options.description`.
- Favorites live in `saved_housings`; there is no table named `favorites`.
- Campuses (destinations) are not in the database. They are hard-coded in
  `backend/src/modules/destination/destination.service.ts`.
