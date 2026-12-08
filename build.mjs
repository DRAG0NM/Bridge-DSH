// Builds the installable bundle into dist-package/ (no node_modules there, so
// every @deepseek-ai/* import resolves to the Harness runtime's own copy).
// Identity and compatibility fields come from the source package.json: one
// source of truth for the bundle manifest.
import { build } from 'esbuild'
import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('.', import.meta.url))
const out = `${root}dist-package/`
const source = JSON.parse(await readFile(`${root}package.json`, 'utf8'))
const PACKAGE = source.name
const VERSION = source.version
const DESCRIPTION = source.description
const LICENSE = source.license
const DSH_RANGE = source.engines?.dsh
if (typeof PACKAGE !== 'string' || PACKAGE.trim() === '') throw new Error('package.json name is required')
if (typeof VERSION !== 'string' || VERSION.trim() === '') throw new Error('package.json version is required')
if (typeof DESCRIPTION !== 'string' || DESCRIPTION.trim() === '') throw new Error('package.json description is required')
if (typeof LICENSE !== 'string' || LICENSE.trim() === '') throw new Error('package.json license is required')
if (typeof DSH_RANGE !== 'string' || !DSH_RANGE.trim().includes('0.2.2-rc.1')) throw new Error('package.json engines.dsh must be a range starting at >=0.2.2-rc.1')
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
  type: 'module',
  main: 'lib/index.js',
  exports: {
    '.': './lib/index.js',
    './client': './lib/client.js',
    './package.json': './package.json',
  },
  engines: { dsh: DSH_RANGE },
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
  license: LICENSE,
}, null, 2) + '\n')

await cp(`${root}cordis.patch.yml`, `${out}cordis.patch.yml`)
await cp(`${root}bin`, `${out}bin`, { recursive: true })
console.log(`built ${out} (${PACKAGE}@${VERSION}, engines.dsh ${DSH_RANGE})`)
