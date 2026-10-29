# 05: HomePage integration tests

**What to build:** Integration tests for the full `HomePage` component, following the existing pattern from `HousingPage.test.tsx` and `LocationsPage.test.tsx`: mock service functions, render inside `AuthContext.Provider` + `MemoryRouter`, interact via `@testing-library/react` + `userEvent`, assert on rendered output.

Mock `listHousingOptions` from the housing service and `fetchBudget` from the budget service. Create test fixtures with multiple housing options that cover different statuses, housing types, amenities, and size/cost ratios.

**Blocked by:** 04a, 04b, 04c (all HomePage sections must be assembled)

**Status:** ready-for-agent

- [ ] "New in Tampere" section renders housing options after fetch resolves
- [ ] "Within your budget" section appears when user is authenticated with a budget
- [ ] "Within your budget" section only shows options with `status === "within"`
- [ ] CTA banner appears when user is not authenticated
- [ ] CTA banner appears when user has no budget
- [ ] "Best value" section sorts options by cost per m²
- [ ] Search bar submission navigates to `/explore?location={value}`
- [ ] "Explore" button on card navigates to `/explore?housing_id={id}`
- [ ] Loading state renders skeleton placeholders
- [ ] Empty state renders when no housing options returned
- [ ] "View all" links point to `/explore`
