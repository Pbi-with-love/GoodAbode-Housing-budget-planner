ALTER TABLE housing_options
ADD COLUMN housing_type TEXT NOT NULL
DEFAULT 'studio'
CHECK (
    housing_type IN (
        'studio',
        'private_apartment',
        'shared_apartment',
        'family_apartment'
    )
);