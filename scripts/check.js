// Static sanity checks for the extension (run in CI): manifest validity,
// referenced files exist, every relative ES-module import resolves, and every
// data-i18n key used in HTML exists. Usage: node scripts/check.js
import { readFileSync, existsSync, readdirSync, statSync } from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { STRINGS } from '../src/i18n/strings.js';

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const errors = [];
const fail = (msg) => errors.push(msg);
const must = (p, why) => existsSync(join(root, p)) || fail(`${why}: missing ${p}`);

// --- manifest -------------------------------------------------------------
const manifest = JSON.parse(readFileSync(join(root, 'manifest.json'), 'utf8'));
if (manifest.manifest_version !== 3) fail('manifest_version must be 3');
if (!/^\d+\.\d+\.\d+$/.test(manifest.version)) fail('version must be x.y.z');
Object.values(manifest.icons || {}).forEach((p) => must(p, 'icon'));
Object.values(manifest.action?.default_icon || {}).forEach((p) => must(p, 'action icon'));
must(manifest.background.service_worker, 'service worker');
must(manifest.side_panel.default_path, 'side panel');
must(manifest.options_page.split('#')[0], 'options page');
for (const cs of manifest.content_scripts) [...(cs.js || []), ...(cs.css || [])].forEach((p) => must(p, 'content script'));

// --- locales --------------------------------------------------------------
const localesDir = join(root, '_locales');
for (const loc of readdirSync(localesDir)) {
  const msgs = JSON.parse(readFileSync(join(localesDir, loc, 'messages.json'), 'utf8'));
  for (const key of ['extName', 'extDescription']) if (!msgs[key]?.message) fail(`_locales/${loc}: missing ${key}`);
  if ((msgs.extName?.message || '').length > 75) fail(`_locales/${loc}: extName > 75 chars`);
  if ((msgs.extDescription?.message || '').length > 132) fail(`_locales/${loc}: extDescription > 132 chars`);
}
if (!existsSync(join(localesDir, manifest.default_locale))) fail('default_locale folder missing');

// --- module imports -------------------------------------------------------
function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}
const srcFiles = walk(join(root, 'src'));
for (const file of srcFiles.filter((f) => f.endsWith('.js'))) {
  const code = readFileSync(file, 'utf8');
  for (const m of code.matchAll(/^\s*import\s[^'"]*['"](\.{1,2}\/[^'"]+)['"]/gm)) {
    const target = resolve(dirname(file), m[1]);
    if (!existsSync(target)) fail(`${relative(root, file)}: cannot resolve import ${m[1]}`);
  }
}

// --- HTML references & i18n keys -----------------------------------------
for (const file of srcFiles.filter((f) => f.endsWith('.html'))) {
  const html = readFileSync(file, 'utf8');
  for (const m of html.matchAll(/(?:src|href)="([^"#:]+)"/g)) {
    if (!existsSync(resolve(dirname(file), m[1]))) fail(`${relative(root, file)}: missing ${m[1]}`);
  }
  for (const m of html.matchAll(/data-i18n(?:-placeholder)?="([^"]+)"/g)) {
    if (!(m[1] in STRINGS.en)) fail(`${relative(root, file)}: unknown i18n key ${m[1]}`);
  }
}

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✓ extension checks passed (${srcFiles.length} source files)`);
