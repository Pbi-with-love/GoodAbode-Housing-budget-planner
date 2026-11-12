/**
 * Downloads the demo photos and (re)renders their WebP variants.
 *
 *   cd backend && npm run media:demo            # only fills in missing files
 *   cd backend && npm run media:demo -- --force # re-downloads and re-renders everything
 */
import 'dotenv/config';
import { DEMO_PHOTOS, IMAGE_SIZES, ensureDemoImages, mediaRoot, renderDemoImage, variantPath } from './demo-images.js';

if (process.argv.includes('--force')) {
  for (const photo of DEMO_PHOTOS) {
    const { bytes } = await renderDemoImage(photo);
    console.log(`  ${photo.key}  ${Object.entries(bytes).map(([k, v]) => `${k} ${(v / 1024).toFixed(0)}kB`).join('  ')}`);
  }
} else {
  await ensureDemoImages();
}

console.log(`${DEMO_PHOTOS.length} demo photos × ${Object.keys(IMAGE_SIZES).join('/')} in ${mediaRoot()}`);
console.log('example:', variantPath(DEMO_PHOTOS[0]!.key, 'medium'));
