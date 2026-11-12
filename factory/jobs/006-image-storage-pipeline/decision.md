ESCALATE

## Why
All 12 acceptance criteria are evidenced in build.md and all three round-1 reviews (security, code, api) are PASS. It still needs a human because it adds a new native runtime dependency (`sharp`, with a lockfile diff of about 625 lines), which is an always-escalate trigger. The musl binary on `node:22-alpine` was never run: Docker was unavailable, so CI will be the first real check.

## What the human should check
- Approve adding `sharp` (0.35.5) as a runtime dependency. Confirm the lockfile entries `@img/sharp-linuxmusl-x64`, `@img/sharp-linuxmusl-arm64` and the matching libvips packages are present (AC11 passed locally). Watch the first CI `npm ci` and test run on `node:22-alpine`.
- Decide grill.md Open 1 (HEIC, non-blocking). Prebuilt sharp can't decode HEVC-HEIC. HEIC passes the type check and then gets 415 "Upload a JPEG, PNG or WebP image." Recommended: accept this for v2 (iOS browsers usually convert to JPEG), and add a backlog item if desktop `.heic` uploads matter. The alternatives are `heic-convert` (wasm, slow, large) or a custom libvips build with libheif in the Dockerfile and CI.
- Confirm the unconfirmed Assumed defaults: `MEDIA_ROOT=/srv/media`, `MEDIA_BASE_URL=/media`, a 10 MiB size limit, a 50 MP pixel limit, and WebP quality 80.
- Note that the module is not wired in. There are no routes, and P4-2 and P4-3 will use it.

Skills: none
