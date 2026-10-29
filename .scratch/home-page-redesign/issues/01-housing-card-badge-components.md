# 01: HousingCard + Badge components with tests

**What to build:** A `HousingCard` component that renders a single housing summary as a card. The card shows: a photo (16:10 aspect ratio, lazy-loaded, object-fit cover) with badges overlaid top-left, the total monthly cost (rent + utilities + internet) formatted with the existing `money()` helper, a bed/bath/m² facts line, the housing name and address (truncated with ellipsis), a budget status amount in green (within) or red (over) — hidden when no budget, and an "Explore" button.

A `Badge` component with four variants: `type` (dark background, always shown, displays the housing_type label), `within` (green), `over` (red), and `amenity` (neutral white, shown when amenities include "Sauna"). A `BudgetStatus` component that renders the remaining or over_by euro amount in the appropriate color, or renders nothing for `no_budget`.

All components use plain CSS with BEM class names matching the design tokens in the mockup (`--accent`, `--ok`, `--danger`, etc.). The visual reference is `frontend/example/home-mockup.html`.

Tests verify: correct total rendering, correct facts string, name/address display, all three budget status states (within shows green amount, over shows red amount, no_budget hides the row), correct badge combinations for different housing_type + status + amenities inputs.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] `HousingCard` renders total formatted as euro using `money()` from `lib/housing`
- [ ] `HousingCard` renders bed/bath/m² facts line (e.g. "1 bd · 1 ba · 35 m²")
- [ ] `HousingCard` renders name and address with text-overflow ellipsis
- [ ] `HousingCard` renders "Explore" button
- [ ] `Badge` renders housing type badge (Studio, Shared, Private, Family)
- [ ] `Badge` renders Within Budget / Over Budget badge when user has budget
- [ ] `Badge` renders Sauna badge when amenities include "Sauna"
- [ ] `BudgetStatus` renders green text with remaining amount for `within` status
- [ ] `BudgetStatus` renders red text with over_by amount for `over` status
- [ ] `BudgetStatus` renders nothing for `no_budget` status
- [ ] Card image uses `aspect-ratio: 16/10`, `object-fit: cover`, `loading="lazy"`
- [ ] Tests cover all rendering variants
