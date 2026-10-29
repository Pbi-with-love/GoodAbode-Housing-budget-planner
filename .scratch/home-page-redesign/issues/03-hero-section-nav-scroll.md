# 03: Hero section with nav scroll behavior

**What to build:** A hero section that fills the viewport (100svh) with a full-bleed background photograph. Over the photo, a dark semi-transparent panel on the left side contains: a two-line headline ("Find your home / in Tampere"), a subheadline ("Compare rent, utilities, and internet — see the real monthly cost before you move."), and the existing `HousingSearchBar` component in simplified mode (`showBudget={false}`, `showBedrooms={false}`, submit label "Compare"). The hero image uses a placeholder path that the user will swap with their own stock photo.

On search submit, the page navigates to `/explore?location={value}` using the existing search bar behavior.

The site navigation bar (`Navigation` component) needs a scroll-aware mode for pages with a hero: when the hero is in view, the nav has a transparent background with white text. When the user scrolls past the hero, the nav transitions to a solid panel background with dark text (CSS class toggle `nav--scrolled`). This is driven by an `IntersectionObserver` watching the hero element.

The visual reference is the hero section in `frontend/example/home-mockup.html`.

**Blocked by:** None (can start immediately)

**Status:** ready-for-agent

- [ ] Hero fills viewport (100svh, min-height 600px) with background image
- [ ] Dark semi-transparent panel on left with headline, subheadline, search bar
- [ ] Headline is two lines: "Find your home" / "in Tampere"
- [ ] `HousingSearchBar` reused in simplified mode
- [ ] Search submit navigates to `/explore?location={value}`
- [ ] Nav shows white text on transparent background when hero is visible
- [ ] Nav transitions to dark text on solid panel background when scrolled past hero
- [ ] Nav transition uses IntersectionObserver, not scroll event listener
- [ ] Responsive: hero panel goes full-width on mobile, nav links hidden on mobile
