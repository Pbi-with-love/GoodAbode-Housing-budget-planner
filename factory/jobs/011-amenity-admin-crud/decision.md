ESCALATE

## Why
All 12 acceptance criteria are evidenced and all three round-1 reviews are PASS. Two escalation triggers still apply. The diff is 483 insertions, over the ~400 line limit, although about 250 of those lines are tests. grill.md also lists `## Assumed` behaviour that no human confirmed: error codes, `key` on PATCH returning 400 `key_immutable`, an `icon: null` clear, and a non-UUID id returning 404. These are new admin-only API behaviour.

## What the human should check
- Confirm the Assumed items in grill.md: codes `amenity_not_found`, `amenity_key_taken`, `amenity_name_taken`, `amenity_in_use` and `key_immutable`, and the 201/200/204 status codes.
- Confirm a `key` on PATCH should return 400 even when it is unchanged.
- Confirm the delete race, where a concurrent link returns 500 and the FK still cascades, is acceptable.
- Check that `amenities_key_key` is the real constraint name in the live DB.
- The diff is mostly tests: about 230 production lines plus the OpenAPI additions. A quick skim is probably enough.

Skills: none
