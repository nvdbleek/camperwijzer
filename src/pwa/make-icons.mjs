#!/usr/bin/env node
/**
 * Generates the PWA icons in public/ from one camper drawing (DESIGN §8).
 * Needs `rsvg-convert` (librsvg; macOS: `brew install librsvg`). The PNGs are committed,
 * so this only runs when the icon changes:  node src/pwa/make-icons.mjs
 */
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const PUBLIC = join(dirname(fileURLToPath(import.meta.url)), '../../public');
const PRIMARY = '#1f5f8b'; // --c-primary in src/ui/theme.css
const ACCENT = '#cde5ff'; // --c-primary-container
const DARK = '#191c1f'; // --c-on-surface

// Camper on a 512 grid, centred on (256,256) and inside the maskable safe zone (r = 205).
const camper = ({ body, glass, stripe, tyre, hub }) => `
  <g transform="translate(-4 -22)">
    <path fill="${body}" d="M112 176h220l56 64h20a16 16 0 0 1 16 16v72a16 16 0 0 1-16 16H112a16 16 0 0 1-16-16V192a16 16 0 0 1 16-16z"/>
    <path fill="${glass}" d="M344 196l38 44h-38z"/>
    <rect fill="${glass}" x="132" y="204" width="68" height="44" rx="10"/>
    <rect fill="${glass}" x="220" y="204" width="56" height="44" rx="10"/>
    <rect fill="${glass}" x="292" y="204" width="36" height="92" rx="8"/>
    <rect fill="${stripe}" x="96" y="300" width="188" height="12"/>
    <rect fill="${stripe}" x="336" y="300" width="88" height="12"/>
    <circle fill="${tyre}" stroke="${body}" stroke-width="10" cx="176" cy="344" r="38"/>
    <circle fill="${tyre}" stroke="${body}" stroke-width="10" cx="344" cy="344" r="38"/>
    <circle fill="${hub}" cx="176" cy="344" r="13"/>
    <circle fill="${hub}" cx="344" cy="344" r="13"/>
  </g>`;

const svg = (inner) => `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">${inner}\n</svg>\n`;
const colored = camper({ body: '#fff', glass: PRIMARY, stripe: ACCENT, tyre: DARK, hub: '#fff' });

const icons = {
  // "any" icon and favicon: rounded square.
  any: svg(`<rect width="512" height="512" rx="112" fill="${PRIMARY}"/>${colored}`),
  // maskable / apple-touch: full bleed, the launcher (or iOS) applies its own shape.
  maskable: svg(`<rect width="512" height="512" fill="${PRIMARY}"/>${colored}`),
  // monochrome: only the alpha channel counts; windows and wheels are cut out.
  monochrome: svg(`<defs><mask id="m">${camper({ body: '#fff', glass: '#000', stripe: '#000', tyre: '#fff', hub: '#000' })}</mask></defs>
  <rect width="512" height="512" fill="#fff" mask="url(#m)"/>`),
};

writeFileSync(join(PUBLIC, 'icon.svg'), icons.any);
const tmp = mkdtempSync(join(tmpdir(), 'cw-icons-'));
const render = (name, size, out) => {
  const src = join(tmp, `${name}.svg`);
  writeFileSync(src, icons[name]);
  execFileSync('rsvg-convert', ['-w', String(size), '-h', String(size), '-o', join(PUBLIC, out), src]);
  console.log('public/' + out);
};
render('any', 192, 'pwa-192.png');
render('any', 512, 'pwa-512.png');
render('maskable', 512, 'pwa-maskable-512.png');
render('monochrome', 512, 'pwa-monochrome-512.png');
render('maskable', 180, 'apple-touch-icon.png');
render('any', 48, 'favicon-48.png');
render('monochrome', 96, 'badge-96.png');
