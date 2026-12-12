#!/usr/bin/env node
// stdio <-> DeepSeek Harness pipe relay for MCP clients (Antigravity, Claude Code, Codex).
// Dependency-free: authenticates with the token file, then forwards bytes both ways.
//
// Env overrides: DSH_HOME, DSH_MCP_BRIDGE_PIPE, DSH_MCP_BRIDGE_TOKEN, DSH_MCP_BRIDGE_WAIT_MS.
import net from 'node:net'
import tls from 'node:tls'
import { createPipeIdentity } from './pipe-tls.mjs'
import { readFileSync } from 'node:fs'
import { homedir, userInfo } from 'node:os'
import { join } from 'node:path'

const home = process.env.DSH_HOME || join(homedir(), '.dsh')
const tokenPath = join(home, 'harness-mcp-token.txt')

function fail(message) {
  process.stderr.write(`[dsh-mcp-bridge] ${message}\n`)
  process.exit(1)
}

// A malformed value must never become `deadline = Date.now() + NaN`: every
// "deadline passed" check is then false and the relay waits forever. Unset or
// empty keeps the default; anything else must be a finite non-negative number.
function waitMs() {
  const raw = process.env.DSH_MCP_BRIDGE_WAIT_MS
  if (raw === undefined || raw.trim() === '') return 15000
  const value = Number(raw)
  if (!Number.isFinite(value) || value < 0) fail(`DSH_MCP_BRIDGE_WAIT_MS 非法（${JSON.stringify(raw)}）：需要有限的非负毫秒数`)
  return value
}

const sleep = ms => new Promise(resolve => setTimeout(resolve, ms))

function pipePath() {
  if (process.env.DSH_MCP_BRIDGE_PIPE) return process.env.DSH_MCP_BRIDGE_PIPE
  try {
    const published = JSON.parse(readFileSync(join(home, 'mcp-bridge', 'endpoint.json'), 'utf8')).pipe
    if (typeof published === 'string' && published) return published
  } catch { /* fall back to the default name */ }
  if (process.platform === 'win32') {
    const user = (userInfo().username || 'user').replace(/[^A-Za-z0-9_.-]/g, '_')
    return `\\\\.\\pipe\\dsh-mcp-bridge-${user}`
  }
  return join(home, 'mcp-bridge', 'bridge.sock')
}

// undefined while Harness has not generated the token yet: the caller keeps
// polling inside the same wait window instead of failing before connect().
function token() {
  const fromEnv = process.env.DSH_MCP_BRIDGE_TOKEN?.trim()
  if (fromEnv) return fromEnv
  try {
    return readFileSync(tokenPath, 'utf8').trim() || undefined
  } catch {
    return undefined
  }
}

function connect(path, deadline) {
  return new Promise((resolve, reject) => {
    const socket = net.connect(path)
    const onError = error => {
      socket.destroy()
      if (Date.now() >= deadline) return reject(error)
      setTimeout(() => connect(path, deadline).then(resolve, reject), 500)
    }
    socket.once('error', onError)
    socket.once('connect', () => {
      // Drop the retry hook before resolving: a later error belongs to the
      // established relay, not to a connect attempt that would spawn a ghost.
      socket.off('error', onError)
      resolve(socket)
    })
  })
}

const deadline = Date.now() + waitMs()

// The host may generate the token file a moment after start-up, so poll for it
// inside the same deadline window before locating and connecting the pipe.
let secret
while ((secret = token()) === undefined) {
  if (Date.now() >= deadline) fail(`读不到 token 文件 ${tokenPath}（Harness 启动并加载插件后会自动生成）`)
  await sleep(50)
}

const path = pipePath()
let socket
try {
  socket = await connect(path, deadline)
} catch (error) {
  fail(`连不上 DeepSeek Harness（${path}）：${error.code ?? error.message}。请确认 Harness 桌面端已启动且 dsh-mcp-bridge 插件已加载。`)
}

// Verify the token-derived server pin before forwarding any MCP bytes. Client
// and server signing keys are distinct; TLS proves possession of each key.
const raw = socket
const identity = createPipeIdentity(secret, 'client')
socket = tls.connect({
  ...identity.options, socket: raw,
})
let secure = false
const handshakeTimeout = setTimeout(() => fail('管道身份认证超时；请同时更新插件与中转脚本'), 10_000)
socket.once('secureConnect', () => {
  if (!identity.verifyPeer(socket)) return fail('PIPE_SERVER_AUTH_FAILED: 请同时更新插件和中转脚本')
  secure = true
  clearTimeout(handshakeTimeout)
  socket.pipe(process.stdout)
  process.stdin.pipe(socket)
})

socket.on('error', error => fail(`连接错误：${error.message}`))
socket.on('close', () => { clearTimeout(handshakeTimeout); process.exit(secure ? 0 : 1) })
process.stdin.on('end', () => socket.end())
