CREATE TABLE IF NOT EXISTS users (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS monthly_budgets (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL UNIQUE,
    amount NUMERIC(12, 2) NOT NULL CHECK (amount >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_monthly_budgets_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE
);


CREATE TABLE IF NOT EXISTS locations (
    id UUID PRIMARY KEY,
    address TEXT NOT NULL,
    city TEXT NOT NULL,
    postal_code TEXT NOT NULL,
    country TEXT NOT NULL,
    latitude NUMERIC(9, 6) NOT NULL,
    longitude NUMERIC(9, 6) NOT NULL
        CHECK (longitude >= -180 AND longitude <= 180),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT chk_location_latitude
        CHECK (latitude >= -90 AND latitude <= 90)
);


CREATE TABLE IF NOT EXISTS housing_options (
    id UUID PRIMARY KEY,
    location_id UUID NOT NULL,
    name TEXT NOT NULL,
    rent NUMERIC(12, 2) NOT NULL CHECK (rent >= 0),
    utilities NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (utilities >= 0),
    internet NUMERIC(12, 2) NOT NULL DEFAULT 0 CHECK (internet >= 0),
    bedrooms INTEGER NOT NULL CHECK (bedrooms >= 0),
    bathrooms INTEGER NOT NULL CHECK (bathrooms >= 0),
    size_m2 NUMERIC(10, 2) NOT NULL CHECK (size_m2 > 0),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_housing_options_location
        FOREIGN KEY (location_id)
        REFERENCES locations(id)
        ON DELETE RESTRICT
);


CREATE TABLE IF NOT EXISTS housing_images (
    id UUID PRIMARY KEY,
    housing_id UUID NOT NULL,
    image_url TEXT NOT NULL,
    display_order INTEGER NOT NULL DEFAULT 0
        CHECK (display_order >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_housing_images_housing
        FOREIGN KEY (housing_id)
        REFERENCES housing_options(id)
        ON DELETE CASCADE
);


CREATE TABLE IF NOT EXISTS saved_housings (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL,
    housing_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    CONSTRAINT fk_saved_housings_user
        FOREIGN KEY (user_id)
        REFERENCES users(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_saved_housings_housing
        FOREIGN KEY (housing_id)
        REFERENCES housing_options(id)
        ON DELETE CASCADE,

    CONSTRAINT uq_saved_housing
        UNIQUE (user_id, housing_id)
);


CREATE TABLE IF NOT EXISTS amenities (
    id UUID PRIMARY KEY,
    name TEXT NOT NULL UNIQUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);


CREATE TABLE IF NOT EXISTS housing_amenities (
    housing_id UUID NOT NULL,
    amenity_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),

    PRIMARY KEY (housing_id, amenity_id),

    CONSTRAINT fk_housing_amenities_housing
        FOREIGN KEY (housing_id)
        REFERENCES housing_options(id)
        ON DELETE CASCADE,

    CONSTRAINT fk_housing_amenities_amenity
        FOREIGN KEY (amenity_id)
        REFERENCES amenities(id)
        ON DELETE CASCADE
);