# Spec: Redesign Home Page as Rental Landing Page

## Problem Statement

The current Home page is a minimal text-only landing with a headline, a description paragraph, and a simplified search bar. It does not showcase any housing options, does not surface budget status, and does not guide visitors toward the Explore page. A first-time visitor has no reason to sign up because there is nothing to browse before creating an account.

## Solution

Replace the Home page with a rental-style landing page inspired by Zumper and Apartments.com. The page opens with a full-bleed hero photograph of a Finnish apartment interior, a two-line headline, a subheadline explaining the value proposition, and the existing `HousingSearchBar` in simplified mode. Below the hero, three paginated card sections present housing options filtered by different criteria. A "How it works" strip closes the page.

The new `HousingCard` component is shared across the Home page and will be reused in Explore later.

## User Stories

1. As an unauthenticated visitor, I want to see housing options on the Home page without logging in, so that I can understand what GoodCode offers before signing up.
2. As a visitor, I want to see a hero section with a search bar, so that I can quickly jump to exploring a specific area in Tampere.
3. As a visitor, I want to type a neighborhood name into the hero search bar and be taken to the Explore page with that area pre-filtered, so that I reach relevant listings immediately.
4. As a visitor, I want to see a "New in Tampere" section showing the newest housing options, so that I can discover recently added listings.
5. As a logged-in user with a budget, I want to see a "Within your budget" section showing only homes whose total is under my budget, sorted by most remaining budget first, so that I can find affordable options quickly.
6. As a logged-out visitor, I want to see a CTA banner in place of the budget section inviting me to sign up, so that I understand the benefit of setting a budget.
7. As a visitor, I want to see a "Best value" section showing homes with the lowest cost per square meter, so that I can find space-efficient options.
8. As a visitor, I want each card to display the total monthly cost (rent + utilities + internet) prominently, so that I see the real cost, not just rent.
9. As a visitor, I want each card to show bedrooms, bathrooms, and size in m², so that I can compare options at a glance.
10. As a visitor, I want each card to show the housing name and address (truncated with ellipsis if long), so that I know where each option is located.
11. As a logged-in user with a budget, I want each card to show how much budget remains (green) or how much I'm over (red), so that I can assess affordability instantly.
12. As a visitor, I want badges on each card showing the housing type (Studio, Shared, Private, Family), so that I can quickly identify the type.
13. As a logged-in user with a budget, I want a Within Budget or Over Budget badge on each card, so that affordability is visible at the image level.
14. As a visitor, I want a Sauna badge on cards whose amenities include "Sauna", so that I can spot this common Finnish amenity.
15. As a visitor, I want to click "Explore" on a card and be taken to the Explore page with that housing option highlighted, so that I can see it on the map.
16. As a visitor, I want to paginate through cards using prev/next buttons (3 visible at a time on desktop), so that I can browse without the page feeling overwhelming.
17. As a tablet user, I want to see 2 cards per page in the card sections, so that the layout adapts to my screen width.
18. As a mobile user, I want to see 1 card per page with prev/next buttons, so that I can browse comfortably on a small screen.
19. As a visitor, I want each section to have a "View all" link that navigates to the Explore page, so that I can see the full list.
20. As a visitor, I want to see loading skeletons while housing data is being fetched, so that the page does not flash empty.
21. As a visitor, I want the navigation bar to show white text on the hero and switch to dark text on a white background when I scroll past the hero, so that nav links are always readable.
22. As a visitor, I want card images to load lazily, so that the page loads quickly even with many images.
23. As a visitor, I want the hero headline to animate in (line rise) on load, so that the page feels polished.
24. As a visitor, I want card sections to fade in as I scroll to them, so that the page has a sense of progression.
25. As a visitor with reduced motion preferences, I want all animations to be suppressed, so that the page respects my accessibility settings.
26. As a visitor, I want to see a "How GoodCode works" strip with 3 steps (Set budget, Explore homes, Compare costs), so that I understand the product flow.

## Implementation Decisions

### Component Architecture

- **`HousingCard`**: A new shared component rendering a single housing option as a card. Accepts a housing summary object (with `total`, `status`, `remaining`, `over_by`) and renders: image with badges, total/month, bed/bath/m² facts, name, address, budget status text, and an "Explore" button. This component will later replace the card in `HousingList` on the Explore page.
- **`Badge`**: A presentational component for card badges. Variants: `type` (housing type), `within` (green), `over` (red), `amenity` (neutral). Derived from the housing option's `housing_type`, `status`, and `amenities` fields.
- **`BudgetStatus`**: A small component rendering the budget remainder or over-by amount in green or red text. Hidden when `status === "no_budget"`.
- **`CardPaginator`**: A wrapper that takes an array of items, a page size (responsive: 3/2/1), and renders a section header with title, "View all" link, prev/next buttons, and the visible slice of `HousingCard` components. Manages page index state internally.
- **`CtaBanner`**: A simple banner component for the logged-out budget replacement. Shows a title, description, and a link to `/register`.
- **`HomePage`**: The page component that replaces `LandingPage`. Fetches data, derives the three card sections, and assembles the layout.

### Data Flow

- On mount, `HomePage` calls `listHousingOptions()` (public GET, no auth) to get all housing options. If the user is logged in, it calls with `user_id` to get budget status attached.
- If logged in, it also calls `fetchBudget(session)` to check whether a budget exists.
- Three sections are derived client-side from the single housing response:
  - **New in Tampere**: first 9 items (already sorted by `created_at DESC` from the API).
  - **Within your budget**: filter `status === "within"`, sort by `remaining` descending, cap at 9. Only shown when `isAuthenticated && budget !== null`.
  - **Best value**: sort by `total / size_m2` ascending, cap at 9.
- The existing `HousingSearchBar` component is reused in the hero with `showBudget={false}` and `showBedrooms={false}`. On submit it navigates to `/explore?location={value}`.
- The "Explore" button on each card navigates to `/explore?housing_id={id}`.

### Navigation Bar Scroll Behavior

- The navigation uses an `IntersectionObserver` on the hero section. When the hero is visible, the nav has transparent background with white text. When the hero leaves the viewport, the nav gets a solid panel background with dark text. This is a CSS class toggle (`nav--scrolled`).

### Card Design

- Image: `aspect-ratio: 16/10`, `object-fit: cover`, `loading="lazy"` (except hero image).
- Badges: positioned absolute top-left of the image. Housing type badge always shown. Budget status badge shown when user has budget. Sauna badge shown when amenities include "Sauna".
- Body: compact padding (14px 16px), total at 20px bold, facts at 15px, name/address with text-overflow ellipsis.
- Footer: budget status text (green/red) left-aligned, Explore button right-aligned. Hidden when `status === "no_budget"` and budget text would be empty.

### Responsive Breakpoints

- Desktop (>1024px): 3 cards per page, page margin 64px, section gap 200px.
- Tablet (<=1024px): 2 cards per page, page margin 32px, section gap 140px.
- Mobile (<=680px): 1 card per page, page margin 20px, section gap 96px.

### Motion

- Hero: masked line reveal on headline (each line rises from behind its baseline), fade-up on subheadline and search bar, slow drift (scale 1.0 to 1.06) on hero image.
- Sections: fade-up triggered by IntersectionObserver on first entry.
- Cards: staggered fade-up (60ms offset per card) within each section.
- All motion gated by `prefers-reduced-motion: no-preference`. Reduced motion fallback shows all content immediately.

### Routing

- `HomePage` replaces `LandingPage` at the `/` route. The `LandingPage` component and its CSS file can be removed.

### Existing "How it works" Strip

- The 3-step strip from the current `LandingPage` is preserved with updated copy: "Set your budget", "Explore homes", "Compare costs". The user will refine copy later.

## Testing Decisions

Tests follow the existing page-level integration pattern used by `HousingPage.test.tsx` and `LocationsPage.test.tsx`: mock service functions, render the page component inside `AuthContext.Provider` and `MemoryRouter`, interact with `@testing-library/react` + `userEvent`, assert on rendered output.

### What makes a good test

Tests should verify external behavior visible to the user, not implementation details. Assert on: rendered text, element visibility, navigation side effects, and correct function call arguments. Do not assert on internal state, CSS classes, or component tree structure.

### Modules to test

1. **`HousingCard`** — renders correct total formatted as euro, correct bed/bath/m² string, correct name and address, correct budget status text (green for within, red for over, hidden for no_budget), correct badges based on housing_type + status + amenities.
2. **`CardPaginator`** — renders correct number of cards for current page, prev button disabled on first page, next button disabled on last page, clicking next advances the page, clicking prev goes back.
3. **`HomePage`** — "New in Tampere" section renders with housing data after fetch resolves. "Within your budget" section appears when user is authenticated and has a budget. CTA banner appears when user is not authenticated. "Best value" section sorts by cost per m². Search bar submission navigates to `/explore?location={value}`. Empty state renders when no housing options exist. Loading skeleton renders while fetch is pending.

### Prior art

- `frontend/src/pages/HousingPage.test.tsx` — mocks `listHousingOptions`, renders page, tests create/edit/delete flows with `userEvent`.
- `frontend/src/pages/LocationsPage.test.tsx` — same pattern for locations.
- Both wrap rendering in `MemoryRouter` and (after recent changes) `AuthContext.Provider` with a mock session.

## Out of Scope

- **Backend changes**: No new endpoints, query parameters, or fields. All filtering and sorting is client-side.
- **Housing detail page**: Cards link to Explore with the option highlighted, not to a dedicated detail view.
- **Reusing `HousingCard` in the Explore page**: Will happen in a follow-up task. The Explore page keeps its existing `HousingCard` component for now.
- **Image optimization pipeline**: No srcset, responsive images, or CDN. Images remain plain `<img>` tags with external URLs.
- **Video/footage**: No video content on the Home page.
- **localStorage token security (httpOnly cookies)**: Revisited later per earlier discussion.
- **Server-side filtering/pagination**: Will be added when the dataset grows beyond what client-side filtering can handle.
- **"Popular" or "Featured" badges**: No backend data to support these. "New" badge also deferred (needs `created_at` exposed to frontend).
- **Hero photo**: The user will provide the final stock photo. Implementation uses a placeholder path (`/src/assets/hero-home.jpg`) that the user swaps in.
- **"How it works" copy refinement**: The user will update the step descriptions later.

## Further Notes

- A working HTML/CSS mockup exists at `frontend/example/home-mockup.html` with the full layout, responsive breakpoints, nav scroll behavior, card design, badges, animations, and all section variants (logged-in, logged-out, empty states). This mockup is the visual reference for implementation.
- Screenshots of the mockup at desktop, tablet, and mobile viewports are in `frontend/example/screenshots/`.
- The design direction used was "place-carries-it" from the taste-skill process, adapted for a functional product page rather than a purely editorial layout.
- The existing `HousingSearchBar` component already has keyboard-navigable autocomplete with a hardcoded `TAMPERE_PLACES` list. No changes needed to reuse it in the hero.
- The `money()` formatter from `lib/housing.ts` should be used for all euro amounts on cards to stay consistent with the rest of the app.
