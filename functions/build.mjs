// Bundles the functions into lib/index.js. The shared pure TypeScript in ../src/model, ../src/engine
// and ../src/data is compiled in; npm packages (firebase-functions, firebase-admin) stay external
// and are installed by Cloud Build from package.json.
import { build } from 'esbuild';

await build({
  entryPoints: ['src/index.ts'],
  outfile: 'lib/index.js',
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  packages: 'external',
  sourcemap: true,
  logLevel: 'info',
});
