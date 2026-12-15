/**
 * Builds dist/embed-lambda.zip for the Lambda sp-hephaestus-embed (handler index.handler).
 *
 *   cd backend && npm run build:lambda
 */
import { execFileSync } from 'node:child_process';
import { cp, copyFile, mkdtemp, rm, stat, mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from 'esbuild';

const out = 'dist/lambda-embed';
const zip = 'dist/embed-lambda.zip';

await rm(out, { recursive: true, force: true });
await mkdir(out, { recursive: true });
await build({
  entryPoints: ['src/lambda/embed.ts'],
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  outfile: `${out}/index.mjs`,
  // Bundled CommonJS dependencies call require() on Node built-ins.
  banner: { js: "import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);" },
});
await cp('knowledge', `${out}/knowledge`, { recursive: true });

// Smoke check: import the bundle where no node_modules exists, so a leaked sharp/argon2/express fails here.
const dir = await mkdtemp(join(tmpdir(), 'embed-lambda-'));
try {
  const file = join(dir, 'index.mjs');
  await copyFile(`${out}/index.mjs`, file);
  execFileSync(
    process.execPath,
    ['--input-type=module', '-e', `const m = await import(${JSON.stringify(file)}); if (typeof m.handler !== 'function') process.exit(1)`],
    { env: { ...process.env, DATABASE_URL: 'postgres://smoke@127.0.0.1/none' }, stdio: ['ignore', 'inherit', 'pipe'] },
  );
} catch (err) {
  console.error(String((err as { stderr?: Buffer }).stderr ?? err));
  throw new Error('Smoke import of the Lambda bundle failed');
} finally {
  await rm(dir, { recursive: true, force: true });
}

await rm(zip, { force: true });
execFileSync('zip', ['-qr', '../embed-lambda.zip', '.'], { cwd: out });
console.log(`${zip} (${((await stat(zip)).size / 1024 / 1024).toFixed(1)} MB)\nHandler: index.handler`);
