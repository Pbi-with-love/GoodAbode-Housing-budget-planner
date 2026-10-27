-- Demo data for local/development databases only. Do not run against production.
-- Requires migrations 0001 through 0003 to have been applied.
-- Re-running updates only these fixed demo IDs and their related demo records.
-- Demo login for both accounts: TampereDemo2026!

BEGIN;

INSERT INTO users (id, name, email, password_hash)
VALUES
    (
        '10000000-0000-4000-8000-000000000001',
        'Tampere Demo User',
        'demo@tampere.local',
        '$argon2id$v=19$m=19456,t=2,p=1$AmzZexa2wgT0GhBTqAufGw$gRbfVbHand2eSyEAsqP3LgrD8skon3Lum3Q7hRuVfjM'
    ),
    (
        '10000000-0000-4000-8000-000000000002',
        'Tampere Student Demo',
        'student@tampere.local',
        '$argon2id$v=19$m=19456,t=2,p=1$+NvfLdvNbr3YkQVeUrKeYA$dser09rZfLq5zPz3XNBUYhWuJfMVwtDLhLH5V/WQTl8'
    )
ON CONFLICT (id) DO UPDATE SET
    name = EXCLUDED.name,
    email = EXCLUDED.email,
    password_hash = EXCLUDED.password_hash,
    updated_at = NOW();

INSERT INTO monthly_budgets (id, user_id, amount)
VALUES
    (
        '20000000-0000-4000-8000-000000000001',
        '10000000-0000-4000-8000-000000000001',
        1100.00
    ),
    (
        '20000000-0000-4000-8000-000000000002',
        '10000000-0000-4000-8000-000000000002',
        1450.00
    )
ON CONFLICT (user_id) DO UPDATE SET
    id = EXCLUDED.id,
    amount = EXCLUDED.amount,
    updated_at = NOW();

-- Tampere locations used by the demo housing options.
INSERT INTO locations (id, address, city, postal_code, country, latitude, longitude)
VALUES
    ('30000000-0000-4000-8000-000000000001', 'Kullervonkatu 4', 'Tampere', '33500', 'Finland', 61.503800, 23.787500),
    ('30000000-0000-4000-8000-000000000002', 'Sammonkatu 38', 'Tampere', '33540', 'Finland', 61.498200, 23.800500),
    ('30000000-0000-4000-8000-000000000003', 'Insinöörinkatu 23', 'Tampere', '33720', 'Finland', 61.450000, 23.852200),
    ('30000000-0000-4000-8000-000000000004', 'Teekkarinkatu 5', 'Tampere', '33720', 'Finland', 61.451700, 23.856200),
    ('30000000-0000-4000-8000-000000000005', 'Pirkankatu 28', 'Tampere', '33230', 'Finland', 61.495800, 23.748100),
    ('30000000-0000-4000-8000-000000000006', 'Hatanpään valtatie 24', 'Tampere', '33100', 'Finland', 61.480000, 23.759600)
ON CONFLICT (id) DO UPDATE SET
    address = EXCLUDED.address,
    city = EXCLUDED.city,
    postal_code = EXCLUDED.postal_code,
    country = EXCLUDED.country,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    updated_at = NOW();

INSERT INTO housing_options (
    id, location_id, name, rent, utilities, internet, bedrooms, bathrooms,
    size_m2, description, housing_type
)
VALUES
    (
        '40000000-0000-4000-8000-000000000001',
        '30000000-0000-4000-8000-000000000001',
        'Tammela Demo Studio', 690.00, 70.00, 20.00, 1, 1, 29.00,
        'Fictional demo listing near Tammela and the city centre.',
        'studio'
    ),
    (
        '40000000-0000-4000-8000-000000000002',
        '30000000-0000-4000-8000-000000000002',
        'Kaleva Demo Apartment', 850.00, 80.00, 25.00, 2, 1, 54.50,
        'Fictional demo listing with tram access and a balcony.',
        'private_apartment'
    ),
    (
        '40000000-0000-4000-8000-000000000003',
        '30000000-0000-4000-8000-000000000003',
        'Hervanta Demo Shared Home', 510.00, 55.00, 20.00, 1, 1, 24.00,
        'Fictional room listing near Tampere University Hervanta Campus.',
        'shared_apartment'
    ),
    (
        '40000000-0000-4000-8000-000000000004',
        '30000000-0000-4000-8000-000000000004',
        'Hervanta Demo Family Home', 1320.00, 140.00, 25.00, 3, 1, 82.00,
        'Fictional demo family listing in the Hervanta area.',
        'family_apartment'
    ),
    (
        '40000000-0000-4000-8000-000000000005',
        '30000000-0000-4000-8000-000000000005',
        'Pyynikki Demo Apartment', 960.00, 85.00, 25.00, 2, 1, 58.00,
        'Fictional demo listing near Pyynikki recreation area.',
        'private_apartment'
    ),
    (
        '40000000-0000-4000-8000-000000000006',
        '30000000-0000-4000-8000-000000000006',
        'Hatanpää Demo Shared Home', 590.00, 60.00, 20.00, 1, 1, 31.00,
        'Fictional shared demo listing south of the city centre.',
        'shared_apartment'
    )
ON CONFLICT (id) DO UPDATE SET
    location_id = EXCLUDED.location_id,
    name = EXCLUDED.name,
    rent = EXCLUDED.rent,
    utilities = EXCLUDED.utilities,
    internet = EXCLUDED.internet,
    bedrooms = EXCLUDED.bedrooms,
    bathrooms = EXCLUDED.bathrooms,
    size_m2 = EXCLUDED.size_m2,
    description = EXCLUDED.description,
    housing_type = EXCLUDED.housing_type,
    updated_at = NOW();

INSERT INTO housing_images (id, housing_id, image_url, display_order)
VALUES
    ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'https://images.unsplash.com/photo-1522708323590-d24dbb6b0267?auto=format&fit=crop&w=1200&q=80', 0),
    ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000002', 'https://images.unsplash.com/photo-1493809842364-78817add7ffb?auto=format&fit=crop&w=1200&q=80', 0),
    ('50000000-0000-4000-8000-000000000003', '40000000-0000-4000-8000-000000000003', 'https://images.unsplash.com/photo-1502672260266-1c1ef2d93688?auto=format&fit=crop&w=1200&q=80', 0),
    ('50000000-0000-4000-8000-000000000004', '40000000-0000-4000-8000-000000000004', 'https://images.unsplash.com/photo-1600210492486-724fe5c67fb0?auto=format&fit=crop&w=1200&q=80', 0),
    ('50000000-0000-4000-8000-000000000005', '40000000-0000-4000-8000-000000000005', 'https://images.unsplash.com/photo-1600607687939-ce8a6c25118c?auto=format&fit=crop&w=1200&q=80', 0),
    ('50000000-0000-4000-8000-000000000006', '40000000-0000-4000-8000-000000000006', 'https://images.unsplash.com/photo-1600607687920-4e2a09cf159d?auto=format&fit=crop&w=1200&q=80', 0)
ON CONFLICT (id) DO UPDATE SET
    housing_id = EXCLUDED.housing_id,
    image_url = EXCLUDED.image_url,
    display_order = EXCLUDED.display_order,
    updated_at = NOW();

INSERT INTO amenities (id, name)
VALUES
    ('60000000-0000-4000-8000-000000000001', 'Balcony'),
    ('60000000-0000-4000-8000-000000000002', 'Bike storage'),
    ('60000000-0000-4000-8000-000000000003', 'Dishwasher'),
    ('60000000-0000-4000-8000-000000000004', 'Laundry room'),
    ('60000000-0000-4000-8000-000000000005', 'Sauna')
ON CONFLICT (name) DO UPDATE SET
    name = EXCLUDED.name,
    updated_at = NOW();

INSERT INTO housing_amenities (housing_id, amenity_id)
SELECT links.housing_id, amenities.id
FROM (VALUES
    ('40000000-0000-4000-8000-000000000001'::uuid, 'Bike storage'),
    ('40000000-0000-4000-8000-000000000001'::uuid, 'Laundry room'),
    ('40000000-0000-4000-8000-000000000002'::uuid, 'Balcony'),
    ('40000000-0000-4000-8000-000000000002'::uuid, 'Dishwasher'),
    ('40000000-0000-4000-8000-000000000003'::uuid, 'Bike storage'),
    ('40000000-0000-4000-8000-000000000003'::uuid, 'Laundry room'),
    ('40000000-0000-4000-8000-000000000004'::uuid, 'Balcony'),
    ('40000000-0000-4000-8000-000000000004'::uuid, 'Dishwasher'),
    ('40000000-0000-4000-8000-000000000004'::uuid, 'Sauna'),
    ('40000000-0000-4000-8000-000000000005'::uuid, 'Balcony'),
    ('40000000-0000-4000-8000-000000000005'::uuid, 'Sauna'),
    ('40000000-0000-4000-8000-000000000006'::uuid, 'Bike storage'),
    ('40000000-0000-4000-8000-000000000006'::uuid, 'Dishwasher')
) AS links(housing_id, amenity_name)
JOIN amenities ON amenities.name = links.amenity_name
ON CONFLICT (housing_id, amenity_id) DO NOTHING;

COMMIT;
