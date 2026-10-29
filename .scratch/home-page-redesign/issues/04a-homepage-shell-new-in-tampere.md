# 04a: HomePage shell: routing, data fetch, "New in Tampere"

**What to build:** A `HomePage` component that replaces `LandingPage` at the `/` route. On mount, it fetches all housing options via `listHousingOptions()` (public, no auth needed for the listing). If the user is logged in, it passes `user_id` to get budget status attached to each option.

The page layout from top to bottom: the hero section (from ticket #03), a "New in Tampere" section, and a "How it works" strip at the bottom.

"New in Tampere" uses `CardPaginator` (from ticket #02) to display the first 9 housing options (the API already returns them sorted by `created_at DESC`, so the first 9 are the newest). The "View all" link points to `/explore`.

The "How it works" strip is carried over from the current `LandingPage` with updated copy: "Set your budget", "Explore homes", "Compare costs". The user will refine copy later.

While housing data is loading, show skeleton placeholders in the card area. If no housing options exist, show an empty state message.

Wire the route: update the router config to render `HomePage` at `/` instead of `LandingPage`.

**Blocked by:** 02: CardPaginator component with tests, 03: Hero section with nav scroll behavior

**Status:** ready-for-agent

- [ ] `HomePage` renders at `/` route (replaces `LandingPage`)
- [ ] Fetches housing options on mount via `listHousingOptions()`
- [ ] Passes `user_id` when user is authenticated
- [ ] "New in Tampere" section shows first 9 options in a `CardPaginator`
- [ ] "View all" link on "New in Tampere" navigates to `/explore`
- [ ] "How it works" strip renders with 3 steps
- [ ] Loading skeleton shown while fetch is pending
- [ ] Empty state shown when no housing options exist
- [ ] Page uses responsive margins (64px / 32px / 20px) and section gaps (200px / 140px / 96px)
