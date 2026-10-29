# 04b: "Within your budget" section + CTA banner

**What to build:** Add the "Within your budget" section to `HomePage`, positioned between "New in Tampere" and "Best value".

When the user is logged in and has a budget (checked via `fetchBudget(session)`): filter the housing options to those with `status === "within"`, sort by `remaining` descending (most headroom first), cap at 9, and render them in a `CardPaginator`. The "View all" link points to `/explore`.

When the user is logged out OR has no budget set: hide the card section entirely and show a `CtaBanner` component instead. The banner displays: title "See what fits your budget", description "Set your monthly budget and we'll show you homes that match.", and a button "Sign up to get started" linking to `/register`. If the user is logged in but has no budget, the button text should be "Set your budget" and link to `/budget`.

If the user has a budget but no options qualify as "within", show the section with an empty state: "No homes within your budget yet. Try adjusting your budget."

**Blocked by:** 04a: HomePage shell: routing, data fetch, "New in Tampere"

**Status:** ready-for-agent

- [ ] Section shown when user is authenticated and has a budget
- [ ] Filters housing options to `status === "within"` only
- [ ] Sorts by `remaining` descending
- [ ] Caps at 9 items
- [ ] CTA banner shown when user is logged out (links to `/register`)
- [ ] CTA banner shown when user has no budget (links to `/budget`)
- [ ] Empty state when budget exists but no options qualify
- [ ] `CtaBanner` component is reusable with configurable title, text, button label, and href
