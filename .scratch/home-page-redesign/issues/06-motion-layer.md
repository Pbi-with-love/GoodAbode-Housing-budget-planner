# 06: Motion layer

**What to build:** Add entrance animations and interactive feedback to the HomePage. All motion is CSS-only (transform + opacity), gated by `prefers-reduced-motion: no-preference`, with a fallback that shows all content immediately when reduced motion is preferred.

Hero signature move: each line of the headline rises from behind its own baseline (~900ms, strong ease-out, second line 110ms delay). Subheadline and search bar fade up after the headline lands.

Hero image: a slow scale drift (1.0 to 1.06 over 20s, alternating) giving the photo subtle life.

Section entrances: each card section and "How it works" strip starts invisible (`opacity: 0, translateY: 24px`) and fades in when it enters the viewport, triggered once by an `IntersectionObserver`.

Card stagger: within each section, cards animate in sequence with 60ms offset per card.

Interactive feedback: Explore button and nav buttons have press feedback (`transform: scale` on `:active`). Cards have a subtle lift on hover (`translateY: -4px`).

The visual reference is the motion defined in the mockup CSS at `frontend/example/home-mockup.html`.

**Blocked by:** 04a: HomePage shell: routing, data fetch, "New in Tampere"

**Status:** ready-for-agent

- [ ] Hero headline lines rise from baseline on load
- [ ] Hero subheadline and search bar fade up after headline
- [ ] Hero image has slow scale drift animation
- [ ] Card sections fade in on scroll (IntersectionObserver, triggered once)
- [ ] Cards stagger within each section (60ms offset)
- [ ] Explore button has press feedback
- [ ] Nav buttons have press feedback
- [ ] Cards lift on hover
- [ ] All animations suppressed when `prefers-reduced-motion: reduce`
- [ ] Content visible immediately without JavaScript (no-JS fallback)
