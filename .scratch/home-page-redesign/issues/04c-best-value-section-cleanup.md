# 04c: "Best value" section + cleanup

**What to build:** Add the "Best value" section to `HomePage`, positioned after "Within your budget" and before "How it works".

Sort all housing options by `total / size_m2` ascending (lowest cost per square meter first), cap at 9, and render in a `CardPaginator`. The facts line on cards in this section includes the cost-per-m² figure (e.g. "1 bd · 1 ba · 35 m² · €19.43/m²"). The "View all" link points to `/explore`.

If no housing options exist, hide this section (it would be empty anyway since "New in Tampere" already handles the global empty state).

Clean up: remove the old `LandingPage` component and its CSS file. Remove any imports or references to `LandingPage` in the router config and elsewhere.

**Blocked by:** 04a: HomePage shell: routing, data fetch, "New in Tampere"

**Status:** ready-for-agent

- [ ] "Best value" section sorts by `total / size_m2` ascending
- [ ] Caps at 9 items
- [ ] Card facts line includes cost-per-m² (e.g. "€19.43/m²")
- [ ] "View all" link navigates to `/explore`
- [ ] Section hidden when no housing options exist
- [ ] Old `LandingPage` component and CSS removed
- [ ] All references to `LandingPage` updated or removed
- [ ] No broken imports or dead code left behind
