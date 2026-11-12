# Demo listing photos

Mock photos for the six seeded demo listings, so the listing cards have
something to show. They are only demo content — not real Tampere listings.

All photos come from [Pexels](https://www.pexels.com) and are used under the
[Pexels license](https://www.pexels.com/license/) (free for commercial use, no
attribution required; credit given here anyway). They are downscaled and
cropped to 3:2 WebP variants by `backend/scripts/demo-images.ts`.

| Listing | Room | Source |
| --- | --- | --- |
| Tammela Demo Studio | Studio | https://www.pexels.com/photo/813692/ |
| Kaleva Demo Apartment | Living room | https://www.pexels.com/photo/11296221/ |
| Hervanta Demo Shared Home | Shared living room | https://www.pexels.com/photo/9565782/ |
| Hervanta Demo Family Home | Family room | https://www.pexels.com/photo/2988860/ |
| Pyynikki Demo Apartment | Corner with armchair | https://www.pexels.com/photo/4846101/ |
| Hatanpää Demo Shared Home | Kitchen and living room | https://www.pexels.com/photo/19916702/ |

Regenerate with `npm run media:demo -- --force` in `backend/`.
