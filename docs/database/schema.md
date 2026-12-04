# Database schema (ER diagram)

The original housing schema was read from Supabase on 2026-11-11. The diagram is Mermaid, so GitLab and VS Code render it directly.

SQLx's bookkeeping table `_sqlx_migrations` is left out: it is a leftover from
the earlier Rust backend and no application code reads it.

The same diagram includes listing ownership and private chat from migrations 0003, 0008 and 0009. Migration [0010_social_media.sql](../../backend/migrations/0010_social_media.sql) defines `activity_groups`, `group_members`, `posts` and `post_comments`. The deletion and nullability notes below describe the original snapshot; the community tables are covered under [social_media v1](#social_media-v1-migration-0010).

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
        uuid owner_id FK "nullable, migration 0003"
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

    %% listing ownership, private chat (0008, 0009) and community tables (0010)
    users |o..o{ housing_options : manages
    users ||..o{ message_conversations : participant_one
    users ||..o{ message_conversations : participant_two
    housing_options |o..o{ message_conversations : "provides listing context"
    message_conversations ||..o{ private_messages : contains
    users ||..o{ private_messages : sends

    users |o..o{ activity_groups : creates
    activity_groups ||--|{ group_members : has
    users ||--o{ group_members : joins
    users ||..o{ posts : writes
    activity_groups |o..o{ posts : hosts
    posts ||..o{ post_comments : receives
    users ||..o{ post_comments : writes

    message_conversations {
        uuid id PK
        uuid participant_one FK "CHECK participant_one < participant_two"
        uuid participant_two FK
        text context_key "unique with participant_one and participant_two"
        uuid listing_id FK "nullable, ON DELETE SET NULL"
        text listing_name "nullable"
        timestamptz one_read_at "nullable"
        timestamptz two_read_at "nullable"
        boolean one_hidden
        boolean two_hidden
        timestamptz created_at
        timestamptz updated_at "inbox sort time"
    }
    private_messages {
        uuid id PK
        uuid conversation_id FK
        uuid sender_id FK
        uuid client_id "unique with conversation_id and sender_id"
        text content
        timestamptz created_at
    }
    activity_groups {
        uuid id PK
        uuid created_by FK "nullable, ON DELETE SET NULL"
        text name
        text description "nullable"
        timestamptz created_at
        timestamptz updated_at
    }
    group_members {
        uuid group_id PK, FK "ON DELETE CASCADE"
        uuid user_id PK, FK "ON DELETE CASCADE"
        text role "CHECK owner, admin, member; at most one owner per group"
        timestamptz joined_at
        timestamptz updated_at "membership last changed"
    }
    posts {
        uuid id PK
        uuid author_id FK "ON DELETE CASCADE"
        uuid group_id FK "NULL for general feed, ON DELETE CASCADE"
        text title "nullable"
        text body
        timestamptz created_at
        timestamptz updated_at
    }
    post_comments {
        uuid id PK
        uuid post_id FK "ON DELETE CASCADE"
        uuid author_id FK "ON DELETE CASCADE"
        text body
        timestamptz created_at
        timestamptz updated_at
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

## Messaging constraints in migrations 0008 and 0009

- `CHECK (participant_one < participant_two)` and `UNIQUE (participant_one, participant_two, context_key)` enforce one thread per ordered pair and context. The backend sets the key to `direct` or the original listing UUID as text. Deleting a listing clears the foreign key and preserves the thread key and listing name.
- `UNIQUE (conversation_id, sender_id, client_id)` deduplicates sends within a thread. Retrying a successful send returns the existing message.
- The inbox sorts by `updated_at DESC, id`. A new conversation starts at creation time. A successful new send sets the timestamp to the message's `created_at`. Reading, hiding and retrying an existing send preserve the timestamp.

## social_media v1 (migration 0010)

- **Private chat.** The ordered pair of participants and `context_key` identify a thread. Contacting a listing owner uses the listing context, so the same pair can discuss different listings separately.
- **Groups.** Creating a group also creates its owner's membership in the same transaction. The composite primary key allows one membership per user per group. The migration enforces `CHECK (role IN ('owner', 'admin', 'member'))` and a partial unique index on `group_members (group_id) WHERE role = 'owner'`. A deferred trigger requires a successor by commit when an owner leaves. Demote the current owner and promote the successor in the same transaction. `created_by` is kept after transfers and becomes `NULL` when the creator account is deleted. A current owner's account cannot be deleted: its membership cascades and the deferred trigger rejects the commit until ownership is transferred or the group is deleted.
- **Posts.** A user can publish an original blog post to the general feed or to one group they belong to. A trigger checks that membership when the post is written; leaving the group later keeps the post. A group discussion starts with a post and continues in its comments.
- **Comments.** Deleting a group cascades to its memberships, posts and their comments. The four tables use row-level security with backend-only access. Deleting a user also deletes their memberships, posts (with every comment on them) and comments. Triggers set `updated_at` on every update of the four tables.
- **Indexes.** `posts (group_id, created_at DESC, id DESC)`, `posts (author_id, created_at DESC, id DESC)`, `post_comments (post_id, created_at, id)`, `post_comments (author_id)`, `group_members (user_id)` and the partial unique owner index.
