// Real Windows named pipes (Unix sockets on other platforms), synthetic secrets only.
import assert from 'node:assert/strict'
import net from 'node:net'
import tls from 'node:tls'
import http from 'node:http'
import {randomBytes, X509Certificate} from 'node:crypto'
import {createPipeIdentity} from '../dist-package/bin/pipe-tls.mjs'
import {apply, removeStaleSocket} from '../dist-package/lib/index.js'
import {spawn} from 'node:child_process'
import {lstat, mkdir, mkdtemp, readFile, stat, writeFile} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {fileURLToPath} from 'node:url'
const home=await mkdtemp(join(tmpdir(),'dmb-pipe-security-'))
const relay=fileURLToPath(new URL('../dist-package/bin/stdio.mjs',import.meta.url))
const secret='synthetic-'+randomBytes(24).toString('hex')
const pipe=n=>process.platform==='win32'?`\\\\.\\pipe\\dmb-pipe-security-${process.pid}-${n}`:join(home,n+'.sock')
const request='{"jsonrpc":"2.0","id":1,"method":"initialize"}\n'
async function run(server,path){await new Promise(r=>server.listen(path,r));const child=spawn(process.env.DSH_TEST_RELAY_NODE||process.execPath,[relay],{env:{...process.env,DSH_HOME:home,DSH_MCP_BRIDGE_PIPE:path,DSH_MCP_BRIDGE_TOKEN:secret,DSH_MCP_BRIDGE_WAIT_MS:'1000'},stdio:['pipe','pipe','pipe']});let stdout='',stderr='';child.stdout.on('data',d=>stdout+=d);child.stderr.on('data',d=>stderr+=d);child.stdin.write(request);const timer=setTimeout(()=>child.kill(),5000);const code=await new Promise(r=>child.on('exit',r));clearTimeout(timer);await new Promise(r=>server.close(r));return {code,stdout,stderr}}
let captured=Buffer.alloc(0)
const imposter=net.createServer(socket=>{socket.once('data',chunk=>{captured=chunk;socket.end()});socket.on('error',()=>{})})
const first=await run(imposter,pipe('imposter'))
assert.ok(!captured.includes(Buffer.from(secret)),'relay leaked its long-term token to a preclaimed pipe')
assert.ok(!captured.includes(Buffer.from(request)),'relay forwarded MCP data before authenticating the server')
assert.equal(first.stdout,'');assert.notEqual(first.code,0)
console.log('PASS preclaimed Windows pipe cannot capture the synthetic long-term secret or MCP data')
let authenticated=false
// Keep the original wrong-key rejection regression. Only its fixture changes:
// the production transport now pins signing keys instead of using TLS-PSK.
const wrongIdentity=createPipeIdentity('wrong-fixture-secret','server')
let unauthorizedBytes=0
const wrongKey=tls.createServer(wrongIdentity.options,socket=>{authenticated=wrongIdentity.verifyPeer(socket);socket.on('data',d=>unauthorizedBytes+=d.length);socket.on('error',()=>{});socket.destroy()})
wrongKey.on('tlsClientError',(_error,socket)=>socket.destroy())
const second=await run(wrongKey,pipe('wrong-key'))
assert.equal(authenticated,false);assert.equal(second.stdout,'');assert.notEqual(second.code,0)
assert.equal(unauthorizedBytes,0);assert.ok(!second.stderr.includes(secret))
console.log('PASS wrong-key server fails authentication before MCP forwarding')

const identity=createPipeIdentity(secret,'server')
const clientIdentity=createPipeIdentity(secret,'client')
for(const own of [identity,clientIdentity]) {const cert=new X509Certificate(own.options.cert);assert.ok(cert.verify(cert.publicKey));tls.createSecureContext(own.options)}
assert.notEqual(new X509Certificate(identity.options.cert).publicKey.export({type:'spki',format:'pem'}),new X509Certificate(clientIdentity.options.cert).publicKey.export({type:'spki',format:'pem'}))
console.log(`PASS role-separated certificate identities load in ${process.versions.electron?'Electron '+process.versions.electron:'Node '+process.versions.node}`)

let received='',protocol
const valid=tls.createServer(identity.options,socket=>{socket.on('error',()=>{});if(!identity.verifyPeer(socket))return socket.destroy();protocol=socket.getProtocol();socket.on('data',d=>{received+=d;socket.end('MCP_FIXTURE_OK\n')})})
valid.on('tlsClientError',(_error,socket)=>socket.destroy())
const third=await run(valid,pipe('valid'))
assert.equal(protocol,'TLSv1.3');assert.equal(received,request);assert.equal(third.stdout,'MCP_FIXTURE_OK\n');assert.equal(third.code,0)
console.log('PASS authenticated TLS 1.3 forwards MCP bytes with the actual relay')

async function rejectsClient(label,options) {
 let accepted=false,bytes=0
 const server=tls.createServer(identity.options,socket=>{socket.on('error',()=>{});if(!identity.verifyPeer(socket))return socket.destroy();accepted=true;socket.on('data',d=>bytes+=d.length)})
 server.on('tlsClientError',(_error,socket)=>socket.destroy())
 const path=pipe(label)
 await new Promise(r=>server.listen(path,r))
 const raw=net.connect(path)
 const socket=tls.connect({...options,socket:raw,rejectUnauthorized:false})
 socket.on('error',()=>{})
 socket.on('secureConnect',()=>socket.write(request))
 const timeout=setTimeout(()=>socket.destroy(),2000)
 await new Promise(r=>socket.on('close',r));clearTimeout(timeout)
 await new Promise(r=>server.close(r))
 assert.equal(accepted,false);assert.equal(bytes,0)
 console.log('PASS '+label+' rejected before MCP admission')
}
await rejectsClient('wrong-client-key',createPipeIdentity('wrong-fixture-secret','client').options)
await rejectsClient('missing-client-certificate',{minVersion:'TLSv1.3'})
await rejectsClient('server-key-reflection',identity.options)
await rejectsClient('TLS-1.2-downgrade',{...clientIdentity.options,minVersion:'TLSv1.2',maxVersion:'TLSv1.2'})

// ---- Batch 1: wait-window parsing, late host startup, socket guard, HTTP -----
async function spawnRelay(env, input = request) {
  const child = spawn(process.env.DSH_TEST_RELAY_NODE || process.execPath, [relay], {env: {...process.env, ...env}, stdio: ['pipe', 'pipe', 'pipe']})
  let stdout = '', stderr = ''
  child.stdout.on('data', data => stdout += data)
  child.stderr.on('data', data => stderr += data)
  const exited = new Promise(resolve => child.on('exit', code => resolve(code)))
  const guard = setTimeout(() => child.kill(), 10_000)
  void exited.finally(() => clearTimeout(guard))
  if (input !== undefined) child.stdin.write(input)
  return {child, exited, streams: () => ({stdout, stderr})}
}

for (const invalid of ['15s', 'NaN', '-1']) {
  const started = Date.now()
  const relayRun = await spawnRelay({DSH_HOME: home, DSH_MCP_BRIDGE_PIPE: pipe('invalid-wait'), DSH_MCP_BRIDGE_TOKEN: secret, DSH_MCP_BRIDGE_WAIT_MS: invalid})
  const code = await relayRun.exited
  const elapsed = Date.now() - started
  const {stderr} = relayRun.streams()
  assert.notEqual(code, 0)
  assert.match(stderr, /DSH_MCP_BRIDGE_WAIT_MS/)
  assert.ok(elapsed < 5000, `DSH_MCP_BRIDGE_WAIT_MS=${JSON.stringify(invalid)} exited after ${elapsed}ms`)
}
console.log('PASS non-numeric / negative DSH_MCP_BRIDGE_WAIT_MS fails deterministically instead of waiting on NaN')

const lateHome = await mkdtemp(join(tmpdir(), 'dmb-late-host-'))
const lateSecret = 'synthetic-' + randomBytes(24).toString('hex')
const latePath = pipe('late-host')
const lateIdentity = createPipeIdentity(lateSecret, 'server')
let lateProtocol
const lateServer = tls.createServer(lateIdentity.options, socket => {
  socket.on('error', () => {})
  if (!lateIdentity.verifyPeer(socket)) return socket.destroy()
  lateProtocol = socket.getProtocol()
  socket.on('data', () => socket.end('MCP_FIXTURE_OK\n'))
})
lateServer.on('tlsClientError', (_error, socket) => socket.destroy())
const lateRun = await spawnRelay({DSH_HOME: lateHome, DSH_MCP_BRIDGE_PIPE: latePath, DSH_MCP_BRIDGE_TOKEN: '', DSH_MCP_BRIDGE_WAIT_MS: '3000'})
const lateStart = (async () => {
  await new Promise(resolve => setTimeout(resolve, 300))
  await writeFile(join(lateHome, 'harness-mcp-token.txt'), lateSecret + '\n')
  await new Promise(resolve => lateServer.listen(latePath, resolve))
})()
const lateCode = await lateRun.exited
await lateStart
await new Promise(resolve => lateServer.close(resolve))
const late = lateRun.streams()
assert.equal(lateCode, 0, late.stderr)
assert.equal(late.stdout, 'MCP_FIXTURE_OK\n')
assert.equal(lateProtocol, 'TLSv1.3')
console.log('PASS pipe and token created 300ms after client start still complete a TLS 1.3 handshake')

const guardRoot = await mkdtemp(join(tmpdir(), 'dmb-socket-guard-'))
await removeStaleSocket(join(guardRoot, 'missing.sock'))
const regular = join(guardRoot, 'regular.sock')
await writeFile(regular, 'keep')
await assert.rejects(removeStaleSocket(regular), /REFUSING_TO_REMOVE_NON_SOCKET/)
assert.equal(await readFile(regular, 'utf8'), 'keep')
const directory = join(guardRoot, 'directory.sock')
await mkdir(directory)
await assert.rejects(removeStaleSocket(directory), /REFUSING_TO_REMOVE_NON_SOCKET/)
assert.ok((await stat(directory)).isDirectory())
console.log('PASS non-socket endpoints are refused and preserved before any rm')
if (process.platform === 'win32') {
  console.log('SKIP live unix-socket removal on win32: Windows named pipes create no filesystem socket for lstat()')
} else {
  const livePath = join(guardRoot, 'live.sock')
  const stale = net.createServer(socket => socket.end())
  await new Promise(resolve => stale.listen(livePath, resolve))
  assert.ok((await lstat(livePath)).isSocket())
  await removeStaleSocket(livePath)
  await assert.rejects(stat(livePath))
  await new Promise(resolve => stale.close(resolve))
  console.log('PASS a real unix socket is removed only after isSocket() proves it')
}

const freePort = () => new Promise((resolve, reject) => {
  const probe = net.createServer()
  probe.once('error', reject)
  probe.listen(0, '127.0.0.1', () => {
    const {port} = probe.address()
    probe.close(() => resolve(port))
  })
})
const httpRequest = (port, {method = 'POST', path = '/mcp', headers = {}, body} = {}) => new Promise((resolve, reject) => {
  const req = http.request({host: '127.0.0.1', port, path, method, headers, agent: false}, res => {
    let data = ''
    res.setEncoding('utf8')
    res.on('data', chunk => data += chunk)
    res.on('end', () => resolve({status: res.statusCode, headers: res.headers, body: data}))
  })
  req.on('error', reject)
  req.setTimeout(4000, () => req.destroy(new Error('HTTP_TIMEOUT')))
  if (body !== undefined) req.write(body)
  req.end()
})

const pluginHome = await mkdtemp(join(tmpdir(), 'dmb-http-plugin-'))
const pluginSecret = 'synthetic-http-' + randomBytes(24).toString('hex')
await writeFile(join(pluginHome, 'harness-mcp-token.txt'), pluginSecret + '\n')
const port = await freePort()
const pluginPipe = pipe('plugin-http')
const disposers = []
const ref = value => ({get: () => value})
const ctx = {
  logger: {info() {}, warn() {}, error() {}},
  effect(fn) {const dispose = fn(); if (typeof dispose === 'function') disposers.push(dispose)},
  on() {},
  get() {return undefined},
}
const previousHome = process.env.DSH_HOME
process.env.DSH_HOME = pluginHome
apply(ctx, {
  pipePath: pluginPipe, httpEnabled: true, host: '127.0.0.1', port, authTokenFile: '', preset: '', maxConcurrentTasks: 1,
  enabled: ref(true), mode: ref('single'), singleProvider: ref('p'), singleModel: ref('a'), singleEffort: ref(''),
  providerId: ref('p'), providerDefaultModel: ref('a'), providerDefaultEffort: ref(''), providerAllowOverrides: ref(false),
  defaultWorkspace: ref(''), autoApprove: ref(false), approvalMode: ref('inherit'), newSessionPermission: ref('default'),
  autoCleanupDays: ref(0), command: ref(''), commandResult: ref(''), cleanupStatus: ref(''),
})
const initialize = JSON.stringify({jsonrpc: '2.0', id: 1, method: 'initialize', params: {protocolVersion: '2025-06-18', capabilities: {}, clientInfo: {name: 'dmb-pipe-security', version: '0'}}})
const postHeaders = (extra = {}) => ({authorization: `Bearer ${pluginSecret}`, 'content-type': 'application/json', accept: 'application/json, text/event-stream', ...extra})
let up
for (let i = 0; i < 100 && !up; i++) {
  try { up = await httpRequest(port, {method: 'GET', headers: {authorization: `Bearer ${pluginSecret}`}}) }
  catch { await new Promise(resolve => setTimeout(resolve, 50)) }
}
assert.ok(up, 'the optional HTTP endpoint did not start')
assert.equal(up.status, 405)
assert.equal((await httpRequest(port, {headers: postHeaders({origin: 'http://evil.example'}), body: initialize})).status, 403)
assert.equal((await httpRequest(port, {headers: postHeaders({origin: 'null'}), body: initialize})).status, 403)
assert.equal((await httpRequest(port, {headers: postHeaders({host: 'evil.example'}), body: initialize})).status, 403)
assert.equal((await httpRequest(port, {path: '/mcp-extra', headers: postHeaders(), body: initialize})).status, 404)
assert.equal((await httpRequest(port, {path: '/mcp?x=1', headers: postHeaders(), body: initialize})).status, 200)
const localNoOrigin = await httpRequest(port, {headers: postHeaders(), body: initialize})
assert.equal(localNoOrigin.status, 200, localNoOrigin.body)
const loopbackOrigin = await httpRequest(port, {headers: postHeaders({origin: `http://127.0.0.1:${port}`}), body: initialize})
assert.equal(loopbackOrigin.status, 200, loopbackOrigin.body)
const endpointFile = join(pluginHome, 'mcp-bridge', 'endpoint.json')
let published
for (let i = 0; i < 100; i++) {
  try { published = JSON.parse(await readFile(endpointFile, 'utf8')); if (published.pipe && published.http) break } catch {}
  await new Promise(resolve => setTimeout(resolve, 50))
}
assert.equal(published.pipe, pluginPipe)
assert.equal(published.http, `http://127.0.0.1:${port}/mcp`)
for (const dispose of disposers.splice(0).reverse()) await dispose()
process.env.DSH_HOME = previousHome
console.log('PASS HTTP rejects non-loopback Origin/Host (403), keeps strict /mcp, and concurrent pipe+HTTP publishes keep both endpoints')
