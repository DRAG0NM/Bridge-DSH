// Builds the installable bundle into dist-package/ (no node_modules there, so
// every @deepseek-ai/* import resolves to the Harness runtime's own copy).
// Identity and compatibility fields come from the source package.json: one
// source of truth for the bundle manifest.
import { build } from 'esbuild'
import { cp, mkdir, readdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const out = `${root}dist-package/`
const source = JSON.parse(await readFile(`${root}package.json`, 'utf8'))
const PACKAGE = source.name
const VERSION = source.version
const DESCRIPTION = source.description
const LICENSE = source.license
const AUTHOR = source.author
const HOMEPAGE = source.homepage
const REPOSITORY = source.repository
const BUGS = source.bugs
const KEYWORDS = source.keywords
const NODE_RANGE = source.engines?.node
const DSH_RANGE = source.engines?.dsh
if (typeof PACKAGE !== 'string' || PACKAGE.trim() === '') throw new Error('package.json name is required')
if (typeof VERSION !== 'string' || VERSION.trim() === '') throw new Error('package.json version is required')
if (typeof DESCRIPTION !== 'string' || DESCRIPTION.trim() === '') throw new Error('package.json description is required')
if (typeof LICENSE !== 'string' || LICENSE.trim() === '') throw new Error('package.json license is required')
if (typeof AUTHOR !== 'string' || AUTHOR.trim() === '') throw new Error('package.json author is required')
if (typeof DSH_RANGE !== 'string' || !/^>=0\.3\.0-rc\.4\s+<\d+\.\d+\.\d+(-0)?$/.test(DSH_RANGE.trim())) throw new Error('package.json engines.dsh must be a range starting at >=0.3.0-rc.4 with an upper bound')
const DSH_PEERS = ['@deepseek-ai/dsh-agent', '@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-session', '@deepseek-ai/dsh-user-approval']

// Shell-shared browser modules (dsh-client-web platform.ts); everything else is inlined.
const PLATFORM_MODULES = [
  'react', 'react/jsx-runtime', 'react-dom', 'react-dom/client', '@deepseek-ai/cordis',
  'zod', '@tanstack/react-virtual', '@deepseek-ai/dsh-client-store',
  '@deepseek-ai/dsh-client-ui-slots', '@deepseek-ai/dsh-client-ui-primitives', '@deepseek-ai/dsh-client-ui-dockkit',
]

await rm(out, { recursive: true, force: true })
await mkdir(`${out}lib`, { recursive: true })

await build({
  entryPoints: [`${root}src/index.ts`],
  outfile: `${out}lib/index.js`,
  bundle: true,
  format: 'esm',
  platform: 'node',
  target: 'node22',
  external: ['@deepseek-ai/*'],
  // Bundled CJS deps (MCP SDK) may call require() on node builtins.
  banner: { js: "import { createRequire as __dmbCreateRequire } from 'node:module'; const require = __dmbCreateRequire(import.meta.url);" },
  logLevel: 'warning',
})

await build({
  entryPoints: [`${root}src/client/index.tsx`],
  outfile: `${out}lib/client.js`,
  bundle: true,
  format: 'cjs',
  platform: 'browser',
  target: 'es2022',
  jsx: 'automatic',
  external: PLATFORM_MODULES,
  banner: { js: `window.__ModuleLoader__.load({ id: ${JSON.stringify(PACKAGE)}, factory: (require) => {\nvar module = { exports: {} }; var exports = module.exports;` },
  footer: { js: 'return module.exports; } });' },
  logLevel: 'warning',
})

await writeFile(`${out}package.json`, JSON.stringify({
  name: PACKAGE,
  version: VERSION,
  description: DESCRIPTION,
  author: AUTHOR,
  license: LICENSE,
  homepage: HOMEPAGE,
  repository: REPOSITORY,
  bugs: BUGS,
  keywords: KEYWORDS,
  publishConfig: { access: 'public' },
  type: 'module',
  main: 'lib/index.js',
  bin: { 'bridge-dsh-stdio': './bin/stdio.mjs' },
  exports: {
    '.': './lib/index.js',
    './client': './lib/client.js',
    './package.json': './package.json',
  },
  files: [
    'lib/',
    'bin/',
    'cordis.patch.yml',
    'README.md',
    'LICENSE',
    'THIRD_PARTY_NOTICES.md',
  ],
  engines: {
    ...(NODE_RANGE ? { node: NODE_RANGE } : {}),
    dsh: DSH_RANGE,
  },
  dsh: {
    bundle: { patch: './cordis.patch.yml' },
    client: {
      platform: 'web',
      inject: [
        '@deepseek-ai/dsh-api-remotes',
        '@deepseek-ai/dsh-client-ui-layout',
        '@deepseek-ai/dsh-client-ui-workspace',
      ],
    },
  },
  peerDependencies: {
    '@deepseek-ai/cordis': '*',
    '@deepseek-ai/schemastery': '*',
    ...Object.fromEntries(DSH_PEERS.map(peer => [peer, DSH_RANGE])),
  },
}, null, 2) + '\n')

await cp(`${root}cordis.patch.yml`, `${out}cordis.patch.yml`)
await mkdir(`${out}bin`, { recursive: true })
for (const entry of await readdir(`${root}bin`)) {
  // pnpm publish rejects CRLF shebangs on Unix bin targets (ERR_PNPM_BIN_CRLF).
  const normalized = (await readFile(`${root}bin/${entry}`, 'utf8')).replace(/\r\n/g, '\n')
  await writeFile(`${out}bin/${entry}`, normalized, 'utf8')
}
await cp(`${root}LICENSE`, `${out}LICENSE`)
await cp(`${root}THIRD_PARTY_NOTICES.md`, `${out}THIRD_PARTY_NOTICES.md`)
const npmReadme = (await readFile(`${root}README.md`, 'utf8'))
  .replace(/src="docs\/images\//g, 'src="https://raw.githubusercontent.com/DRAG0NM/Bridge-DSH/main/docs/images/')
  .replace(/href="(README\.[A-Za-z-]+\.md)"/g, 'href="https://github.com/DRAG0NM/Bridge-DSH/blob/main/$1"')
  .replace(/\]\((docs\/[^)]+)\)/g, '](https://github.com/DRAG0NM/Bridge-DSH/blob/main/$1)')
  .replace(/\]\((CONTRIBUTING\.md|SECURITY\.md|THIRD_PARTY_NOTICES\.md|LICENSE)\)/g, '](https://github.com/DRAG0NM/Bridge-DSH/blob/main/$1)')
await writeFile(`${out}README.md`, npmReadme)
console.log(`built ${out} (${PACKAGE}@${VERSION}, engines.dsh ${DSH_RANGE})`)
