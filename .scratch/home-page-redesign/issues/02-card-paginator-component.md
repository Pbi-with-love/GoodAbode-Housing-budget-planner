# 02: CardPaginator component with tests

**What to build:** A `CardPaginator` component that wraps an array of items and renders them as a paginated grid of `HousingCard` components. The component manages its own page index state.

The layout: a section header row with the section title on the left, and on the right a "View all" link (accepts an href prop) plus round prev/next buttons. Below, a CSS grid of cards showing only the current page's slice. The grid is responsive: 3 columns on desktop (>1024px), 2 on tablet (≤1024px), 1 on mobile (≤680px). The page size matches the column count so one "page" of cards fills one row.

Prev button is disabled on page 0. Next button is disabled on the last page. Items are capped at a configurable max (default 9), so at most 3 pages on desktop. The component resets to page 0 if the items array changes.

**Blocked by:** 01: HousingCard + Badge components with tests

**Status:** ready-for-agent

- [ ] Renders section title from prop
- [ ] Renders "View all" link with configurable href
- [ ] Renders prev/next round buttons
- [ ] Shows correct number of cards for current page (3/2/1 responsive)
- [ ] Prev button disabled on first page
- [ ] Next button disabled on last page
- [ ] Clicking next advances to the next page of cards
- [ ] Clicking prev returns to the previous page
- [ ] Resets to page 0 when items change
- [ ] Caps items at configurable max (default 9)
- [ ] Tests cover pagination state and button interactions
