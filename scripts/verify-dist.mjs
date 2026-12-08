// Verifies the installable bundle in dist-package/ against the source manifest.
// Run after `npm run build`; exits non-zero on any mismatch.
import { readFile, stat } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const dist = `${root}dist-package/`
const failures = []
const check = (ok, label, detail) => {
  if (ok) console.log(`PASS  ${label}`)
  else { failures.push(label); console.error(`FAIL  ${label}${detail === undefined ? '' : `: ${detail}`}`) }
}
const text = async path => readFile(path, 'utf8')
const exists = async path => stat(path).then(() => true, () => false)

const source = JSON.parse(await text(`${root}package.json`))
const manifest = JSON.parse(await text(`${dist}package.json`))

check(manifest.name === source.name, 'dist name matches source', `${manifest.name} != ${source.name}`)
check(manifest.version === source.version, 'dist version matches source', `${manifest.version} != ${source.version}`)
check(manifest.description === source.description, 'dist description matches source')
check(manifest.license === source.license, 'dist license matches source', `${manifest.license} != ${source.license}`)
check(manifest.type === 'module' && manifest.main === 'lib/index.js', 'dist type/main')
check(manifest.engines?.dsh === source.engines?.dsh, 'dist engines.dsh matches source', `${manifest.engines?.dsh} != ${source.engines?.dsh}`)
check(/^>=0\.2\.2-rc\.1 <0\.2\.3$/.test(manifest.engines?.dsh ?? '') || /^>=0\.2\.2-rc\.1 </.test(manifest.engines?.dsh ?? ''), 'dist engines.dsh is an rc.x range', manifest.engines?.dsh)

check(manifest.dsh?.bundle?.patch === './cordis.patch.yml', 'dist dsh.bundle.patch')
check(manifest.dsh?.client?.platform === 'web', 'dist dsh.client.platform is web', manifest.dsh?.client?.platform)
const inject = manifest.dsh?.client?.inject ?? []
check(['@deepseek-ai/dsh-api-remotes', '@deepseek-ai/dsh-client-ui-layout', '@deepseek-ai/dsh-client-ui-workspace'].every(pkg => inject.includes(pkg)), 'dist dsh.client.inject entries', JSON.stringify(inject))

const exportsMap = manifest.exports ?? {}
check(exportsMap['.'] === './lib/index.js', 'dist exports["."]')
check(exportsMap['./client'] === './lib/client.js', 'dist exports["./client"]')
check(exportsMap['./package.json'] === './package.json', 'dist exports["./package.json"]')

const peers = manifest.peerDependencies ?? {}
check(peers['@deepseek-ai/cordis'] === '*' && peers['@deepseek-ai/schemastery'] === '*', 'dist cordis/schemastery peers stay "*"')
for (const peer of ['@deepseek-ai/dsh-agent', '@deepseek-ai/dsh-llm', '@deepseek-ai/dsh-session', '@deepseek-ai/dsh-user-approval']) {
  check(peers[peer] === manifest.engines?.dsh, `dist peer ${peer} matches engines.dsh`, `${peers[peer]}`)
}

const patch = await text(`${dist}cordis.patch.yml`)
check(/^\s*- id: mcp-bridge\s*$/m.test(patch), 'dist cordis.patch.yml keeps id: mcp-bridge')
check(new RegExp(`^\\s*name: ${source.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'm').test(patch), 'dist cordis.patch.yml name matches package name')

for (const file of ['lib/index.js', 'lib/client.js', 'bin/stdio.mjs', 'bin/pipe-tls.mjs']) {
  check(await exists(`${dist}${file}`), `dist ${file} exists`)
}
const client = await text(`${dist}lib/client.js`)
const banner = /window\.__ModuleLoader__\.load\(\{\s*id:\s*"([^"]+)"/.exec(client)
check(banner !== null, 'client bundle registers through window.__ModuleLoader__.load')
check(banner?.[1] === source.name, 'client module id matches package name', `${banner?.[1]} != ${source.name}`)
check(/return module\.exports; \} \}\);/.test(client), 'client bundle closes the module-loader factory')

for (const file of ['bin/stdio.mjs', 'bin/pipe-tls.mjs']) {
  const result = spawnSync(process.execPath, ['--check', `${dist}${file}`], { encoding: 'utf8' })
  check(result.status === 0, `node --check ${file}`, (result.stderr || result.stdout).trim().split('\n')[0])
}

if (failures.length > 0) {
  console.error(`\nverify-dist: ${failures.length} check(s) failed`)
  process.exitCode = 1
} else {
  console.log(`\nverify-dist OK: ${source.name}@${source.version} (engines.dsh ${manifest.engines.dsh})`)
}
