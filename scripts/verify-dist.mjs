// Verifies the installable bundle in dist-package/ against the source manifest.
// Run after `npm run build`; exits non-zero on any mismatch.
import { readFile, stat } from 'node:fs/promises'
import { spawnSync } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { validateBoundedDshRange } from './dsh-range.mjs'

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
check(manifest.engines?.node === source.engines?.node, 'dist engines.node matches source', `${manifest.engines?.node} != ${source.engines?.node}`)
check(manifest.engines?.dsh === source.engines?.dsh, 'dist engines.dsh matches source', `${manifest.engines?.dsh} != ${source.engines?.dsh}`)
const dshRangeError = validateBoundedDshRange(manifest.engines?.dsh)
check(dshRangeError === null, 'dist engines.dsh is a bounded 0.3.0-rc.4 + 0.4.0-rc.2 range', dshRangeError ?? manifest.engines?.dsh)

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
const escapedName = source.name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
check(/^\s*- id: mcp-bridge\s*$/m.test(patch), 'dist cordis.patch.yml keeps id: mcp-bridge')
check(new RegExp(`^\\s*name:\\s*(?:${escapedName}|'${escapedName}'|"${escapedName}")\\s*$`, 'm').test(patch), 'dist cordis.patch.yml name matches package name')
check(manifest.publishConfig?.access === 'public', 'dist publishConfig.access is public', manifest.publishConfig?.access)
check(manifest.bin?.['bridge-dsh-stdio'] === './bin/stdio.mjs', 'dist bin exposes bridge-dsh-stdio')
check(Array.isArray(manifest.keywords) && manifest.keywords.includes('dsh-plugin'), 'dist keywords include dsh-plugin')

for (const file of ['lib/index.js', 'lib/client.js', 'bin/stdio.mjs', 'bin/pipe-tls.mjs', 'README.md', 'LICENSE', 'THIRD_PARTY_NOTICES.md']) {
  check(await exists(`${dist}${file}`), `dist ${file} exists`)
}
const client = await text(`${dist}lib/client.js`)
const banner = /window\.__ModuleLoader__\.load\(\{\s*id:\s*"([^"]+)"/.exec(client)
check(banner !== null, 'client bundle registers through window.__ModuleLoader__.load')
check(banner?.[1] === source.name, 'client module id matches package name', `${banner?.[1]} != ${source.name}`)
check(/return module\.exports; \} \}\);/.test(client), 'client bundle closes the module-loader factory')

for (const file of ['bin/stdio.mjs', 'bin/pipe-tls.mjs']) {
  const binContent = await text(`${dist}${file}`)
  check(!binContent.includes('\r'), `${file} uses LF line endings`)
  const result = spawnSync(process.execPath, ['--check', `${dist}${file}`], { encoding: 'utf8' })
  check(result.status === 0, `node --check ${file}`, (result.stderr || result.stdout).trim().split('\n')[0])
}

const serverSrc = await text(`${root}src/index.ts`)
const registeredTools = [...serverSrc.matchAll(/server\.tool\(\s*'([^']+)'/g)].map(m => m[1])
check(registeredTools.length > 0, 'source registers MCP tools', `${registeredTools.length}`)

const readmeLocales = [
  ['README.md', 'en'],
  ['README.zh-CN.md', 'zh-CN'],
  ['README.zh-TW.md', 'zh-TW'],
  ['README.ja.md', 'ja'],
  ['README.fr.md', 'fr'],
  ['README.de.md', 'de'],
]
for (const [docName, locale] of readmeLocales) {
  const docPath = `${root}${docName}`
  const raw = await text(docPath)
  const prose = raw.replace(/```[\s\S]*?```/g, '')
  check(!/\{\{[^{}\s]+\}\}|\b(?:TODO|TBD|FIXME)\b/.test(prose), `${docName} has no placeholders`)
  check(!raw.includes('dsh-mcp-bridge-web'), `${docName} has no stale package name`)
  check(raw.includes(source.name), `${docName} names package ${source.name}`)
  check(/^#\s+.+/m.test(raw) || /<h1\b[^>]*>[^<]*\S[\s\S]*?<\/h1>/i.test(raw), `${docName} has an H1 heading`)
  check(raw.includes(`MCP%20tools-${registeredTools.length}`), `${docName} badge matches ${registeredTools.length} MCP tools`)
  const missingTools = registeredTools.filter(name => !raw.includes(name))
  check(missingTools.length === 0, `${docName} lists all registered tools`, missingTools.join(', '))
  const bannerSvg = await text(`${root}docs/images/${locale}/banner.svg`)
  check(new RegExp(`>${registeredTools.length}\\s+(?:MCP|outils)`).test(bannerSvg), `docs/images/${locale}/banner.svg matches ${registeredTools.length} MCP tools`)
  const brokenLinks = []
  for (const m of raw.matchAll(/!\[[^\]]*\]\(([^)\s]+)\)|\[[^\]]+\]\(([^)#\s]+)(?:#[^)]*)?\)|\b(?:src|href)=["']([^"'#]+)(?:#[^"']*)?["']/g)) {
    const target = m[1] ?? m[2] ?? m[3]
    if (!target || /^(https?:|mailto:|data:|#)/.test(target)) continue
    if (!(await exists(resolve(dirname(docPath), decodeURIComponent(target))))) brokenLinks.push(target)
  }
  check(brokenLinks.length === 0, `${docName} relative links resolve`, brokenLinks.join(', '))
}

if (failures.length > 0) {
  console.error(`\nverify-dist: ${failures.length} check(s) failed`)
  process.exitCode = 1
} else {
  console.log(`\nverify-dist OK: ${source.name}@${source.version} (engines.dsh ${manifest.engines.dsh})`)
}
