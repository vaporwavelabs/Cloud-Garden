// Build Cloud Garden for a weak connection:   cd tools && npm install && node build.mjs
//  1. Bundles and minifies the game code (src/main.js and everything it imports, three.js and cannon-es included)
//     into src/app.js: one download instead of ~40, about half the size.
//  2. Writes a build id (a hash of the code, models and boot loader) so caches know when something changed.
//  3. Inlines src/boot.js into src/index.html between the BOOT markers, so the launcher appears at once.
// src/main.js keeps working on its own (open index.html?dev to run the unbundled modules while editing).
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync, readdirSync, statSync } from 'node:fs';
import { dirname, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');
const V = join(SRC, 'vendor');

// import.meta.url inside a blob-loaded bundle would be the blob URL, so each file's own folder is put in its place
const metaUrl = {
  name: 'meta-url',
  setup(b) {
    b.onLoad({ filter: /\.js$/ }, (args) => {
      let code = readFileSync(args.path, 'utf8');
      if (!code.includes('import.meta.url') || args.path.startsWith(V)) return { contents: code, loader: 'js' };
      const dir = relative(SRC, dirname(args.path)).split('\\').join('/');
      code = code.split('import.meta.url').join(`(window.__CG_BASE + ${JSON.stringify(dir ? dir + '/' : '')})`);
      return { contents: code, loader: 'js' };
    });
  },
};

await build({
  entryPoints: [join(SRC, 'main.js')], outfile: join(SRC, 'app.js'), bundle: true, format: 'esm', minify: true,
  target: ['es2020'], legalComments: 'eof', logLevel: 'warning',
  plugins: [metaUrl, {
    name: 'three-addons',
    setup(b) {
      b.onResolve({ filter: /^three\/addons\// }, (a) => ({ path: join(V, 'three/addons', a.path.slice('three/addons/'.length)) }));
      b.onResolve({ filter: /^three$/ }, () => ({ path: join(V, 'three/three.module.js') }));
      b.onResolve({ filter: /^cannon-es$/ }, () => ({ path: join(V, 'cannon-es/cannon-es.js') }));
    },
  }],
});

const hash = createHash('sha256');
const files = ['app.js', 'boot.js', 'sw.js'];
for (const f of readdirSync(SRC)) if (/\.(gltf|bin)$/.test(f)) files.push(f);
for (const f of readdirSync(join(SRC, 'creature'))) if (/\.(gltf|bin)$/.test(f)) files.push('creature/' + f);
for (const f of files.sort()) hash.update(f).update(readFileSync(join(SRC, f)));
const VERSION = hash.digest('hex').slice(0, 10);

const boot = readFileSync(join(SRC, 'boot.js'), 'utf8').replace("var VERSION = 'dev';", `var VERSION = '${VERSION}';`);
const htmlPath = join(SRC, 'index.html');
const html = readFileSync(htmlPath, 'utf8');
const a = html.indexOf('/*BOOT*/'), z = html.indexOf('/*/BOOT*/');
if (a < 0 || z < 0) throw new Error('BOOT markers not found in index.html');
writeFileSync(htmlPath, html.slice(0, a + 8) + '\n' + boot.trim() + '\n' + html.slice(z));
console.log(`app.js ${(statSync(join(SRC, 'app.js')).size / 1e3).toFixed(0)} KB, build ${VERSION}`);
