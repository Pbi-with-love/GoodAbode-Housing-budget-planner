# Database Schema

Entity-relationship diagram for `backend/migrations/0001_initial.sql`.

```mermaid
erDiagram
    users {
        UUID id PK
        TEXT name
        TEXT email UK
        TEXT password_hash
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    monthly_budgets {
        UUID id PK
        UUID user_id FK "UK, one budget per user"
        NUMERIC amount "must be >= 0"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    locations {
        UUID id PK
        TEXT address
        TEXT city
        TEXT postal_code
        TEXT country
        NUMERIC latitude "-90 to 90"
        NUMERIC longitude "-180 to 180"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    housing_options {
        UUID id PK
        UUID location_id FK
        TEXT name
        NUMERIC rent "must be >= 0"
        NUMERIC utilities "default 0, must be >= 0"
        NUMERIC internet "default 0, must be >= 0"
        INTEGER bedrooms "must be >= 0"
        INTEGER bathrooms "must be >= 0"
        NUMERIC size_m2 "must be > 0"
        TEXT description
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    housing_images {
        UUID id PK
        UUID housing_id FK
        TEXT image_url
        INTEGER display_order "default 0, must be >= 0"
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    saved_housings {
        UUID id PK
        UUID user_id FK "UK with housing_id"
        UUID housing_id FK "UK with user_id"
        TIMESTAMPTZ created_at
    }

    amenities {
        UUID id PK
        TEXT name UK
        TIMESTAMPTZ created_at
        TIMESTAMPTZ updated_at
    }

    housing_amenities {
        UUID housing_id PK, FK
        UUID amenity_id PK, FK
        TIMESTAMPTZ created_at
    }

    users ||--o| monthly_budgets : "has one budget"
    users ||--o{ saved_housings : "saves"
    locations ||--o{ housing_options : "is location of"
    housing_options ||--o{ housing_images : "has images"
    housing_options ||--o{ saved_housings : "is saved as"
    housing_options ||--o{ housing_amenities : "has amenities"
    amenities ||--o{ housing_amenities : "is assigned to"
```

## Foreign Key Behavior

| Table | Column | References | On delete |
| --- | --- | --- | --- |
| `monthly_budgets` | `user_id` | `users.id` | `CASCADE` |
| `housing_options` | `location_id` | `locations.id` | `RESTRICT` |
| `housing_images` | `housing_id` | `housing_options.id` | `CASCADE` |
| `saved_housings` | `user_id` | `users.id` | `CASCADE` |
| `saved_housings` | `housing_id` | `housing_options.id` | `CASCADE` |
| `housing_amenities` | `housing_id` | `housing_options.id` | `CASCADE` |
| `housing_amenities` | `amenity_id` | `amenities.id` | `CASCADE` |
