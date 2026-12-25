// Every page except sign-in must sit behind the signed-in guard in src/app/_layout.tsx.
import { readFileSync, readdirSync } from 'node:fs';
import { join, relative, sep } from 'node:path';

const app = join(import.meta.dirname, '..', 'src', 'app');
const files = readdirSync(app, { recursive: true, withFileTypes: true }).filter((f) => f.isFile()).map((f) => relative(app, join(f.parentPath, f.name)).split(sep).join('/'));
const routes = files.filter((f) => !f.endsWith('_layout.tsx') && !f.startsWith('(tabs)/')).map((f) => f.replace(/\.tsx$/, '')).filter((r) => r !== 'sign-in');
const layout = readFileSync(join(app, '_layout.tsx'), 'utf8');
const missing = routes.filter((r) => !layout.includes(`'${r}'`) && !layout.includes(`name="${r}"`));
if (missing.length) { console.error(`Not guarded: ${missing.join(', ')}`); process.exit(1); }
console.log(`${routes.length} pages, all behind sign-in`);
