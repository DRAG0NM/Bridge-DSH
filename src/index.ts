/**
 * @drag0nm/bridge-dsh — host face.
 *
 * Runs an MCP (Streamable HTTP) server inside DeepSeek Harness so an external
 * clients (such as Antigravity, Claude Code, or Codex) can hand tasks to Harness agents. Provider / model /
 * reasoning effort / default workspace / auto-approve are volatile config
 * fields edited live by the client-face toolbar through `ctx.remote.settings`,
 * so a toolbar change never restarts this plugin or interrupts running tasks.
 */
import type { Context } from '@deepseek-ai/cordis'
import Schema from '@deepseek-ai/schemastery'
import { createUserMessage, ReasoningEffortId } from '@deepseek-ai/dsh-llm'
import { foldConsumedWork, installModelSelection } from '@deepseek-ai/dsh-agent'
import { SessionId } from '@deepseek-ai/dsh-session'
import { setApprovalPolicy } from '@deepseek-ai/dsh-user-approval'
import { applyNewSessionPermission, type NewSessionPermission } from './permissions.ts'
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js'
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js'
import { z } from 'zod'
import { randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { mkdir, open, readFile, realpath, rename, rm, stat, writeFile, lstat } from 'node:fs/promises'
import http from 'node:http'
import net from 'node:net'
import tls from 'node:tls'
import { createPipeIdentity, PIPE_PROTOCOL } from '../bin/pipe-tls.mjs'
import { homedir, userInfo } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js'
import { buildCatalog, findModel, type Catalog } from './catalog.ts'
import { SessionLedger } from './ledger.ts'
import { createFileLogger, type BridgeLogger } from './log.ts'
import { ACTIVE, TaskStore, type StoredTask, type TaskProgress } from './tasks.ts'
import { configVersion, normalizeLiveSelection, sameSelection, select, type Selection, type SelectionSettings } from './selection.ts'
import { Semaphore } from './scheduler.ts'
import { SessionFiles, validateSessionId } from './session-files.ts'
import { readJson } from './persistence.ts'
import { samePath } from './paths.ts'
import { PERMANENT_DELETE_SUPPORTED, PERMANENT_DELETE_MESSAGE, refusePermanentDelete } from './deletion.ts'
import { collectDoctorReport } from './doctor.ts'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'

const BRIDGE_PACKAGE = (() => {
  try {
    const raw = JSON.parse(readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
    return {
      name: typeof raw.name === 'string' && raw.name ? raw.name : '@drag0nm/bridge-dsh',
      version: typeof raw.version === 'string' && raw.version ? raw.version : '0.0.0',
    }
  } catch {
    return { name: '@drag0nm/bridge-dsh', version: '0.0.0' }
  }
})()

const DSH_RUNTIME_VERSION: string | null = (() => {
  try {
    const req = createRequire(import.meta.url)
    const pkg = req('@deepseek-ai/dsh-agent/package.json') as { version?: unknown }
    return typeof pkg.version === 'string' && pkg.version ? pkg.version : null
  } catch {
    return null
  }
})()

export const name = 'mcp-bridge'
export const inject = ['llm', 'agents', 'agentPresets', 'workspaceRegistry', 'sessionPersistence', 'permissionPresets']

type Mode = 'single' | 'provider'

export const Config = Schema.object({
  pipePath: Schema.string().default('').description('本地管道路径；留空为 \\\\.\\pipe\\dsh-mcp-bridge-<用户名>（Windows）或 $DSH_HOME/mcp-bridge/bridge.sock'),
  httpEnabled: Schema.boolean().default(false).description('额外开启 Streamable HTTP 端点（给不支持 stdio 的客户端用）'),
  host: Schema.string().default('127.0.0.1').description('HTTP 监听地址'),
  port: Schema.number().default(8090).description('HTTP 监听端口'),
  authTokenFile: Schema.string().default('').description('Bearer token 文件；留空为 $DSH_HOME/harness-mcp-token.txt'),
  preset: Schema.string().default('').description('Agent preset；留空用默认'),
  maxConcurrentTasks: Schema.number().default(2),
  enabled: Schema.boolean().default(true).volatile(),
  mode: Schema.union(['single', 'provider'] as const).default('single').volatile(),
  singleProvider: Schema.string().default('').volatile(),
  singleModel: Schema.string().default('').volatile(),
  singleEffort: Schema.string().default('').volatile(),
  providerId: Schema.string().default('').volatile(),
  providerDefaultModel: Schema.string().default('').volatile(),
  providerDefaultEffort: Schema.string().default('').volatile(),
  providerAllowOverrides: Schema.boolean().default(false).volatile(),
  defaultWorkspace: Schema.string().default('').volatile(),
  autoApprove: Schema.boolean().default(false).volatile(),
  approvalMode: Schema.union(['inherit', 'ask', 'never'] as const).default('inherit').volatile(),
  newSessionPermission: Schema.union(['default', 'read-only', 'workspace-write', 'danger-full-access'] as const).default('default').volatile().description('仅用于新建 MCP 会话；续聊与恢复保留会话已有权限'),
  autoCleanupDays: Schema.number().default(0).volatile().description('自动归档早于 N 天的 MCP 会话；0 关闭。保留旧配置键，不永久删除文件'),
  // Toolbar → host mailbox (JSON strings); see handleCommand.
  command: Schema.string().default('').volatile(),
  commandResult: Schema.string().default('').volatile(),
  cleanupStatus: Schema.string().default('').volatile(),
})

interface Ref<T> { get(): T }
interface BridgeConfig {
  pipePath: string
  httpEnabled: boolean
  host: string
  port: number
  authTokenFile: string
  preset: string
  maxConcurrentTasks: number
  enabled: Ref<boolean>
  mode: Ref<Mode>
  singleProvider: Ref<string>
  singleModel: Ref<string>
  singleEffort: Ref<string>
  providerId: Ref<string>
  providerDefaultModel: Ref<string>
  providerDefaultEffort: Ref<string>
  providerAllowOverrides?: Ref<boolean>
  defaultWorkspace: Ref<string>
  autoApprove: Ref<boolean>
  approvalMode?: Ref<'inherit' | 'ask' | 'never'>
  newSessionPermission?: Ref<NewSessionPermission>
  autoCleanupDays: Ref<number>
  command: Ref<string>
  commandResult: Ref<string>
  cleanupStatus: Ref<string>
}

interface WorkspaceLike {
  readonly id: string
  readonly path?: string
  readonly defaultEnvironmentId?: string
  readonly title: string
  readonly sessionIds: readonly string[]
  attachSession(id: unknown): Promise<void>
  detachSession?(id: unknown): Promise<void>
}

interface TaskArgs {
  task: string
  workspace?: string
  sessionId?: string
  provider?: string
  model?: string
  reasoningEffort?: string
  title?: string
}

/** In-memory companion of a stored task: completion promise and cancel hook. */
interface TaskRuntime {
  done: Promise<void>
  controller: AbortController
  sessionId?: string
  cancel?: () => void
  detach?: () => void
}

/** How often a waiting MCP call emits a progress notification (keeps the client's idle timer alive). */
const PROGRESS_INTERVAL_MS = Number(process.env.DSH_MCP_BRIDGE_PROGRESS_MS) || 30_000
/** How often a running task's session is sampled for progress / approval state. */
const MONITOR_INTERVAL_MS = Number(process.env.DSH_MCP_BRIDGE_MONITOR_MS) || 5_000
const MAX_OWNED_AGENTS = 8

function dshHome(): string {
  return process.env.DSH_HOME || join(homedir(), '.dsh')
}

/** Default local endpoint: a per-user named pipe on Windows, a socket file elsewhere. Must match bin/stdio.mjs. */
function defaultPipePath(): string {
  if (process.platform === 'win32') {
    const user = (userInfo().username || 'user').replace(/[^A-Za-z0-9_.-]/g, '_')
    return `\\\\.\\pipe\\dsh-mcp-bridge-${user}`
  }
  return join(dshHome(), 'mcp-bridge', 'bridge.sock')
}

/**
 * Remove a stale Unix socket file, but never anything else: a regular file,
 * directory, or symlink at the socket path is a sign of a misconfiguration and
 * must not be silently deleted.
 */
export async function removeStaleSocket(path: string): Promise<void> {
  let info
  try { info = await lstat(path) } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return
    throw error
  }
  if (!info.isSocket()) throw new Error(`REFUSING_TO_REMOVE_NON_SOCKET: ${path} 已存在但不是 Unix socket，拒绝删除`)
  await rm(path, { force: true })
}

/** Host names treated as this machine's loopback in the optional HTTP transport. */
function isLoopbackHostname(hostname: string): boolean {
  const name = hostname.toLowerCase()
  return name === '127.0.0.1' || name === 'localhost' || name === '::1' || name === '[::1]'
}

function hostnameOf(authority: string): string | undefined {
  try { return new URL(`http://${authority}`).hostname } catch { return undefined }
}

function isLoopbackOrigin(origin: string): boolean {
  try {
    const url = new URL(origin)
    return url.protocol === 'http:' && isLoopbackHostname(url.hostname)
  } catch { return false }
}


function text(value: unknown) {
  return { content: [{ type: 'text' as const, text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }] }
}

function failure(message: string) {
  return { content: [{ type: 'text' as const, text: message }], isError: true }
}
async function loadToken(file: string, logger: BridgeLogger): Promise<string> {
  const path = file || join(dshHome(), 'harness-mcp-token.txt')
  try {
    const token = (await readFile(path, 'utf8')).trim()
    if (token) return token
    throw new Error('TOKEN_EMPTY: refusing to replace an existing empty token')
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error
  }
  const token = randomBytes(24).toString('hex')
  await mkdir(dirname(path), { recursive: true })
  let tokenHandle
  try { tokenHandle = await open(path, 'wx', 0o600) } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'EEXIST') throw error
    const existing = (await readFile(path, 'utf8')).trim()
    if (!existing) throw new Error('TOKEN_EMPTY')
    return existing
  }
  try { await tokenHandle.writeFile(token + '\n'); await tokenHandle.sync() } finally { await tokenHandle.close() }
  logger.info(`generated MCP token at ${path}`)
  return token
}

export function apply(ctx: Context, config: BridgeConfig): void {
  const c = ctx as any
  const logger = createFileLogger(ctx.logger, join(dshHome(), 'mcp-bridge', 'bridge.log'))
  const ledger = new SessionLedger(join(dshHome(), 'mcp-bridge', 'sessions.json'))
  type RouteControl = { taskSignal: AbortSignal; ready: Promise<void>; activate: () => void; reset: (nextSignal?: AbortSignal) => void }
  type Owned = { agent: any; dispose: () => Promise<void>; selection: RouteControl }
  const owned = new Map<string, Owned>()
  const sessionLocks = new Map<string, Promise<unknown>>()
  const runtimes = new Map<string, TaskRuntime>()
  // A cancelled task whose runtime is still draining is not settled yet, so it
  // stays protected from history truncation until its outcome is durable.
  const taskStore = new TaskStore(join(dshHome(), 'mcp-bridge', 'tasks.json'), () => logger.error('STORAGE_WRITE_FAILED: task progress durability degraded'), r => ACTIVE.includes(r.status) || runtimes.has(r.id))
  const files = new SessionFiles(dshHome())
  const dispatching = new Map<string, StoredTask>()
  let unloading = false
  /** A record is live until no runtime is draining it, even after it turns terminal. */
  const isLive = (record: StoredTask) => ACTIVE.includes(record.status) || runtimes.has(record.id)
  // Queued work reserves a handle, but only the admitted task owns execution.
  const executingSessions = new Map<string, string>() // sessionId -> taskId
  const reservedSessions = () => new Set([
    ...executingSessions.keys(),
    ...[...taskStore.records.values()].filter(r => ACTIVE.includes(r.status) && r.sessionId).map(r => r.sessionId!),
    ...[...runtimes.values()].flatMap(r => r.sessionId ? [r.sessionId] : []),
  ])
  const semaphore = new Semaphore(() => config.maxConcurrentTasks)

  // ---- model selection ---------------------------------------------------

  const catalog = (): Promise<Catalog> => buildCatalog(ctx)

  function defaultSelection(): Selection | undefined {
    return c.get('agentDefaultModel')?.currentSelection?.()
  }

  function snapshot(): SelectionSettings {
    return {
      enabled: config.enabled.get(), mode: config.mode.get(),
      singleProvider: config.singleProvider.get(), singleModel: config.singleModel.get(), singleEffort: config.singleEffort.get(),
      providerId: config.providerId.get(), providerDefaultModel: config.providerDefaultModel.get(), providerDefaultEffort: config.providerDefaultEffort.get(),
      providerAllowOverrides: config.providerAllowOverrides?.get() ?? false,
      approvalMode: config.approvalMode?.get() ?? 'inherit',
      newSessionPermission: config.newSessionPermission?.get() ?? 'default',
      harnessDefaultPermission: c.get('permissionPresets')?.defaultPreset,
      defaultWorkspace: config.defaultWorkspace.get(), fallback: defaultSelection(),
    }
  }

  async function resolveSelection(model?: string, reasoningEffort?: string, provider?: string) {
    const settings = snapshot()
    const selection = select(settings, { model, reasoningEffort, provider }, await catalog())
    if (configVersion(settings) !== configVersion(snapshot())) throw new Error('CONFIG_CONFLICT: 配置在解析期间改变，请重试')
    return { selection, version: configVersion(settings), settings }
  }

  // ---- workspace resolution ---------------------------------------------

  const registry = () => c.workspaceRegistry as {
    environments?: { mainDirectory(id: string): string; get?(id: string): unknown }
    list(): WorkspaceLike[]
    get(id: unknown): WorkspaceLike | undefined
    resolveByPath(path: string): Promise<WorkspaceLike | undefined>
    create(path: string, title?: string): Promise<WorkspaceLike>
    archivedSessionIds: readonly string[]
    pinnedSessionIds: readonly string[]
    archiveSession(id: unknown, options?: { stopActivity?: boolean }): Promise<void>
    unarchiveSession(id: unknown): Promise<void>
    unpinSession(id: unknown): Promise<void>
  }

  // DSH 0.4 workspaces own an environment whose main directory is the starting
  // cwd; 0.3 records carry `path` directly. Non-throwing for discovery/listing.
  function tryWorkspacePath(workspace: WorkspaceLike): string | undefined {
    const id = workspace.defaultEnvironmentId
    if (id !== undefined) {
      try {
        const dir = registry().environments?.mainDirectory(id)
        if (dir) return dir
      } catch {
        return undefined
      }
    }
    return workspace.path || undefined
  }

  function workspacePath(workspace: WorkspaceLike): string {
    const path = tryWorkspacePath(workspace)
    if (!path) throw new Error(`工作区 ${workspace.id} 没有可用的主目录`)
    return path
  }

  async function findWorkspace(query: string): Promise<WorkspaceLike | undefined> {
    const list = registry().list()
    const direct = list.find(w => w.id === query)
      ?? list.find(w => w.title === query)
      ?? list.find(w => {
        const path = tryWorkspacePath(w)
        return path !== undefined && samePath(path, query)
      })
    if (direct || !/[\\/]/.test(query)) return direct
    // Resolve Windows 8.3 short paths (e.g. RUNNER~1) and symlinks against canonicalized main directories.
    const canonical = await realpath(query).catch(() => undefined)
    if (!canonical) return undefined
    for (const w of list) {
      const path = tryWorkspacePath(w)
      if (path === undefined) continue
      if (samePath(path, canonical)) return w
      const canonicalPath = await realpath(path).catch(() => undefined)
      if (canonicalPath && samePath(canonicalPath, canonical)) return w
    }
    return undefined
  }

  function workspaceNotFound(query: string): Error {
    const names = registry().list().map(w => `${w.title} (${w.id})`).join('; ')
    return new Error(`找不到工作区 "${query}"。现有工作区：${names || '（无）'}`)
  }

  async function ensureDirectory(path: string): Promise<string> {
    const canonical = await realpath(path).catch(() => resolve(path))
    const info = await stat(canonical).catch(() => undefined)
    if (!info?.isDirectory()) throw new Error(`目录不存在：${path}`)
    return canonical
  }

  /**
   * Pick the session workspace: an explicitly requested one > the toolbar default.
   * Only an explicitly requested directory path may create a new workspace.
   */
  async function resolveTarget(args: TaskArgs): Promise<{ cwd: string; workspace?: WorkspaceLike }> {
    if (args.workspace) {
      const known = await findWorkspace(args.workspace)
      if (known) return { cwd: await ensureDirectory(workspacePath(known)), workspace: known }
      if (!/[\\/]/.test(args.workspace)) throw workspaceNotFound(args.workspace)
      const cwd = await ensureDirectory(args.workspace)
      const reg = registry()
      const workspace = (await reg.resolveByPath(cwd)) ?? (await reg.create(cwd))
      return { cwd, workspace }
    }
    const preferred = config.defaultWorkspace.get()
    if (preferred) {
      const workspace = await findWorkspace(preferred)
      if (!workspace) throw new Error(`默认工作区 ${preferred} 已不存在，请在 Harness 工具栏重新选择`)
      return { cwd: await ensureDirectory(workspacePath(workspace)), workspace }
    }
    throw new Error('未指定 workspace，且 Harness 工具栏未设置默认工作区。请在 Harness 右下角工具栏选择默认工作区，或明确告诉我用哪个工作区。')
  }

  // ---- agents --------------------------------------------------------------

  async function presetId(): Promise<string> {
    return (await c.agentPresets.resolve(config.preset || undefined)).id
  }

  function agentOptions(selection: Selection) {
    return {
      provider: selection.provider,
      model: selection.model,
      ...(selection.reasoningEffort ? { reasoningEffort: ReasoningEffortId(selection.reasoningEffort) } : {}),
    }
  }

  /** Keep handles for reuse; evict the least recently used idle ones (never one with a running task). */
  function remember(id: string, handle: Owned) {
    owned.delete(id)
    owned.set(id, handle)
    const busy = reservedSessions()
    for (const [candidate, old] of owned) {
      if (owned.size <= MAX_OWNED_AGENTS) break
      if (candidate === id || busy.has(candidate)) continue
      owned.delete(candidate)
      void old.dispose().catch(error => logger.warn(`dispose ${candidate} failed`))
    }
  }

  function approvalPolicyOf(session: unknown): string | undefined {
    const approval = c.get('approval')
    return approval?.effectivePolicy?.(session) ?? approval?.overrideOf?.(session)
  }

  function applyApproval(agent: any, mode: SelectionSettings['approvalMode'], initializing = false) {
    // No grant is synthesized; Harness approval supports ask/never and allowed-once only.
    if (mode === 'inherit') return
    if (initializing) setApprovalPolicy(agent.session, mode)
    else {
      const approval = c.get('approval')
      if (!approval?.setPolicy) throw new Error('APPROVAL_UNAVAILABLE: 无法安全应用审批设置')
      approval.setPolicy(agent, mode)
    }
  }

  function routeControl(taskSignal: AbortSignal): RouteControl {
    let activate!: () => void
    const ready = new Promise<void>(resolve => { activate = resolve })
    return {
      taskSignal,
      ready,
      activate,
      // Detach this route from the task that owned it: a later Harness UI turn or
      // the next MCP task on the same handle must not inherit an aborted signal
      // or a never-resolved `ready` gate.
      reset(nextSignal?: AbortSignal) {
        this.taskSignal = nextSignal ?? new AbortController().signal
        this.activate()
      },
    }
  }

  function installRoute(agentCtx: Context, control: RouteControl) {
    installModelSelection(agentCtx)
    // Official resume may wake persisted inbox work before its Promise returns.
    // Hold its first pre-step until admission is durable and monitoring is attached.
    agentCtx.on('agent/pre-step', async (_payload, next) => {
      const signal = control.taskSignal
      signal.throwIfAborted()
      let detach = () => {}
      const aborted = new Promise<never>((_resolve, reject) => {
        const onAbort = () => reject(signal.reason)
        signal.addEventListener('abort', onAbort, { once: true })
        detach = () => signal.removeEventListener('abort', onAbort)
      })
      try { await Promise.race([control.ready, aborted]); signal.throwIfAborted(); return await next() } finally { detach() }
    })
  }

  async function createAgent(args: TaskArgs, selection: Selection, target: { cwd: string; workspace?: WorkspaceLike }, permissions: SelectionSettings, id: string, signal: AbortSignal) {
    const { cwd, workspace } = target
    const preset = await presetId()
    const control = routeControl(signal)
    const sessionId = SessionId(id)
    let handle
    try {
      handle = await c.agents.create({
        sessionId, meta: { cwd, agentPreset: preset }, agentOptions: agentOptions(selection),
        setup: async (agentCtx: Context, agent: any) => {
          await c.agentPresets.mount(agentCtx, preset)
          installRoute(agentCtx, control)
          applyNewSessionPermission(c.get('permissionPresets'), agent.session, permissions.newSessionPermission ?? 'default')
          applyApproval(agent, permissions.newSessionPermission === 'default' ? permissions.approvalMode : 'inherit', true)
        },
      })
    } catch (error) {
      // installRoute already hooked this agent's pre-step; release its gate and
      // detach the aborted signal so a later Harness UI turn on the same handle
      // never waits on a dead route.
      control.reset()
      throw error
    }
    remember(sessionId, { ...handle, selection: control })
    if (workspace) await workspace.attachSession(sessionId)
    const title = `[MCP] ${args.title || args.task.replace(/\s+/g, ' ').slice(0, 40)}`
    c.get('sessionTitle')?.rename(handle.agent.session, title)
    await ledger.add(sessionId, { title, createdAt: Date.now(), workspaceId: workspace?.id })
    return handle.agent
  }

  async function continueAgent(id: string, selection: Selection, mode: SelectionSettings['approvalMode'], signal: AbortSignal, taskId: string) {
    validateSessionId(id)
    const executingElsewhere = () => executingSessions.has(id) && executingSessions.get(id) !== taskId
    const settle = async (agent: any) => {
      if (!executingElsewhere() && agent.status === 'running') {
        let timer: ReturnType<typeof setTimeout> | undefined
        try { await Promise.race([agent.whenIdle(), new Promise(resolve => { timer = setTimeout(resolve, 30) })]) }
        finally { clearTimeout(timer) }
      }
    }
    const known = owned.get(id)
    if (known) {
      await settle(known.agent)
      if (known.agent.status === 'running' || executingElsewhere()) throw new Error('SESSION_BUSY: Harness 中的会话仍在运行')
      remember(id, known)
      known.agent.model.select(agentOptions(selection))
      known.selection.taskSignal = signal
      applyApproval(known.agent, mode)
      return known.agent
    }
    if (!(await ledger.get(id))) throw new Error('SESSION_NOT_MANAGED: 只能恢复或接管本插件创建的会话')
    const live = c.agents.get(SessionId(id))
    if (live) {
      await settle(live)
      if (live.status === 'running' || executingElsewhere()) throw new Error('SESSION_BUSY: Harness 中的会话仍在运行')
      const origin = live.session?.header?.origin
      if (origin === 'subagent') throw new Error('SUBAGENT_NOT_CONTINUABLE: 子智能体会话不能通过此工具继续')
      if (origin === 'side' || origin === 'rewind') throw new Error(`NON_CONTINUABLE_ORIGIN: ${origin} 会话不能通过此工具继续`)
      const cat = await catalog()
      const opt = live.options?.provider && live.options?.model
        ? { provider: live.options.provider, model: live.options.model, ...(live.options.reasoningEffort ? { reasoningEffort: live.options.reasoningEffort } : {}) }
        : undefined
      const current: Selection | undefined = live.model?.current?.() ?? live.model?.selection?.() ?? live.model?.currentSelection?.() ?? opt
      if (!current || !sameSelection(normalizeLiveSelection(current, cat), normalizeLiveSelection(selection, cat))) {
        const curLabel = current ? `${current.provider}/${current.model}${current.reasoningEffort ? ` (${current.reasoningEffort})` : ''}` : '未知'
        const reqLabel = `${selection.provider}/${selection.model}${selection.reasoningEffort ? ` (${selection.reasoningEffort})` : ''}`
        throw new Error(`CONFIG_CONFLICT: 该 [MCP] 会话当前正由 Harness 持有为 live 状态（${curLabel}），与工具栏当前锁定配置（${reqLabel}）不一致；请对齐工具栏配置或重开 Harness 后重试`)
      }
      const policy = approvalPolicyOf(live.session)
      if (mode !== 'inherit' && policy !== mode) {
        throw new Error(`CONFIG_CONFLICT: 该 [MCP] 会话当前审批策略（${policy ?? 'unknown'}）与工具栏配置（${mode}）不一致，不能静默覆盖外部 live 会话的审批保护`)
      }
      // Reuse only the selected live agent. It remains unowned and receives no bridge hooks, preset changes, or approval rewrites.
      if (c.agents.get(SessionId(id)) !== live) throw new Error('SESSION_CHANGED: live 会话已变化，请重试')
      if (live.status === 'running' || executingElsewhere()) throw new Error('SESSION_BUSY: Harness 中的会话仍在运行')
      live.model?.select?.(agentOptions(selection))
      return live
    }
    const snapshot = await requireSession(id, false)
    const snapshotOrigin = snapshot?.header?.origin
    if (snapshotOrigin === 'subagent') throw new Error('SUBAGENT_NOT_CONTINUABLE: 子智能体会话不能通过此工具继续')
    if (snapshotOrigin === 'side' || snapshotOrigin === 'rewind') throw new Error(`NON_CONTINUABLE_ORIGIN: ${snapshotOrigin} 会话不能通过此工具继续`)
    const preset = await presetId()
    if (c.agents.get(SessionId(id))) throw new Error('SESSION_CHANGED: 恢复期间 live 会话已出现，请重试')
    const control = routeControl(signal)
    let handle
    try {
      handle = await c.agents.resume({
        resumeSessionId: SessionId(id), agentOptions: agentOptions(selection),
        setup: async (agentCtx: Context, agent: any) => {
          await c.agentPresets.mount(agentCtx, preset)
          installRoute(agentCtx, control)
          // A resumed session's recorded choice outranks agentOptions, so record this task's route.
          agent.model.select(agentOptions(selection))
          applyApproval(agent, mode, true)
        },
      })
    } catch (error) {
      // Official resume can wake persisted inbox work inside `setup`; release the
      // gate and detach the aborted signal so a failed resume does not poison the
      // next pre-step on that handle.
      control.reset()
      throw error
    }
    remember(id, { ...handle, selection: control })
    return handle.agent
  }

  async function withSessionLock<T>(id: string, fn: () => Promise<T>): Promise<T> {
    const previous = sessionLocks.get(id) ?? Promise.resolve()
    const next = previous.then(fn, fn)
    const tail = next.catch(() => undefined)
    sessionLocks.set(id, tail)
    try { return await next } finally { if (sessionLocks.get(id) === tail) sessionLocks.delete(id) }
  }

  // This is the resolved request envelope at the official dispatch seam, not a
  // guessed TaskRecord selection or evidence of provider billing/receipt.
  c.on('llm/stream', (request: any, next: () => AsyncIterable<any>) => {
    const record = dispatching.get(String(request.sessionId))
    if (!record) return next()
    const observed: Selection = { provider: request.provider, model: request.model, ...(request.reasoningEffort === undefined ? {} : { reasoningEffort: String(request.reasoningEffort) }) }
    const runtime = runtimes.get(record.id)
    runtime?.controller.signal.throwIfAborted()
    if (!sameSelection(record, observed)) throw new Error('CONFIG_CONFLICT: 实际请求与本任务锁定配置冲突，已阻止发送')
    const stream = next()
    record.effectiveSelection = observed
    record.selectionEvidence = 'llm/stream'
    record.requestCount = (record.requestCount ?? 0) + 1
    taskStore.save(record)
    logger.info(JSON.stringify({ taskId: record.id, sessionId: record.sessionId, configVersion: record.configVersion, event: 'request-dispatch', ...observed }))
    return stream
  }, { prepend: true })

  // ---- tasks ---------------------------------------------------------------
  //
  // A task never times out on this side: it runs until the agent goes idle.
  // A monitor samples the session every few seconds (steps, tool calls,
  // pending approvals) and persists the record, so callers can reconnect,
  // wait again, or learn that a Harness restart interrupted the work.

  function summarize(messages: readonly any[]) {
    const toolCalls: { name: string; arguments: string }[] = []
    let finalText = ''
    for (const message of messages) {
      if (message.role !== 'assistant') continue
      const texts: string[] = []
      for (const block of message.content ?? []) {
        if (block.type === 'text' && block.text) texts.push(block.text)
        if (block.type === 'tool-call') toolCalls.push({ name: block.name, arguments: String(block.arguments ?? '').slice(0, 1000) })
      }
      if (texts.length) finalText = texts.join('\n')
    }
    const totalTextLength = finalText.length
    const totalToolCalls = toolCalls.length
    const textTruncated = totalTextLength > 20000
    const toolCallsTruncated = totalToolCalls > 50
    return {
      finalText: finalText.slice(0, 20000),
      toolCalls: toolCalls.slice(-50),
      ...(textTruncated ? { textTruncated: true, totalTextLength } : {}),
      ...(toolCallsTruncated ? { toolCallsTruncated: true, totalToolCalls } : {}),
    }
  }

  interface MonitorState { eventSeq: number; approvals: Map<string, { toolName: string; reason?: string }>; singleUseSeen: boolean }

  /** Sample one running task's session into its progress record. */
  function sample(record: StoredTask, agent: any, state: MonitorState) {
    const messages = agent.session.deriveMessages().slice(record.baseline ?? 0)
    let steps = 0
    let toolCalls = 0
    let lastTool: string | undefined
    let lastText: string | undefined
    for (const message of messages) {
      if (message.role !== 'assistant') continue
      steps++
      for (const block of message.content ?? []) {
        if (block.type === 'tool-call') { toolCalls++; lastTool = block.name }
        if (block.type === 'text' && block.text) lastText = block.text
      }
    }
    try {
      for (const event of agent.session.snapshotEvents(state.eventSeq)) {
        if (event.type === 'approval/asked') {
          const tool = String(event.data.toolName)
          state.approvals.set(String(event.data.id), { toolName: tool })
          const reason = state.singleUseSeen ? 'no-reusable-grant; previous-result-allowed-once' : 'operation-requires-approval; scope-not-persisted'
          if (Number(event.seq) >= (record.eventBaseline ?? 0)) {
            record.approvalDiagnostics = [...(record.approvalDiagnostics ?? []), { tool, reason }].slice(-40)
            logger.info(JSON.stringify({ taskId: record.id, sessionId: record.sessionId, configVersion: record.configVersion, approval: record.approval, event: 'approval-request', tool, grantHit: false, reason }))
          }
        } else if (event.type === 'approval/decided') {
          const tool = state.approvals.get(String(event.data.id))?.toolName ?? 'unknown'
          state.approvals.delete(String(event.data.id))
          if (event.data.outcome === 'allowed-once') state.singleUseSeen = true
          if (Number(event.seq) >= (record.eventBaseline ?? 0)) {
            record.approvalDiagnostics = [...(record.approvalDiagnostics ?? []), { tool, outcome: String(event.data.outcome), reason: 'official-approval-result' }].slice(-40)
            logger.info(JSON.stringify({ taskId: record.id, sessionId: record.sessionId, configVersion: record.configVersion, event: 'approval-decided', tool, outcome: event.data.outcome }))
          }
        }
      }
      state.eventSeq = Number(agent.session.seq)
    } catch { logger.warn(`task ${record.id}: approval diagnostics unavailable`) }
    const pendingApproval = [...state.approvals.values()].at(-1)
    const previous = record.progress
    const changed = steps !== previous.steps || toolCalls !== previous.toolCalls || !!pendingApproval !== !!previous.pendingApproval
    const progress: TaskProgress = {
      steps,
      toolCalls,
      ...(lastTool ? { lastTool } : {}),
      ...(lastText ? { lastText: lastText.slice(-300) } : {}),
      lastActivityAt: changed ? Date.now() : previous.lastActivityAt,
      ...(pendingApproval ? { pendingApproval } : {}),
    }
    record.progress = progress
    if (ACTIVE.includes(record.status)) record.status = pendingApproval ? 'waiting_approval' : 'running'
    taskStore.save(record)
  }

  async function durable(_record: StoredTask) {
    // TaskStore owns generation-checked receipts for every captured record.
    await taskStore.flush()
  }

  /** whenIdle is only a boundary; the owned log suffix supplies the outcome. */
  async function follow(record: StoredTask, agent: any, runtime: TaskRuntime, prompt?: string) {
    const signal = runtime.controller.signal
    signal.throwIfAborted()
    if (unloading) throw new Error('BRIDGE_UNLOADING')
    const state: MonitorState = { eventSeq: 0, approvals: new Map(), singleUseSeen: false }
    const cancel = () => agent.cancel({ kind: 'user' })
    let timer: ReturnType<typeof setInterval> | undefined
    try {
      if (prompt !== undefined) {
        record.baseline = agent.session.deriveMessages().length
        record.eventBaseline = Number(agent.session.seq)
        record.status = 'running'
        record.startedAt = Date.now()
        await durable(record)
        signal.throwIfAborted()
        if (configVersion(snapshot()) !== record.configVersion) throw new Error('CONFIG_CONFLICT: 配置在启动准备期间改变，请重试')
        if (agent.status !== undefined && agent.status !== 'idle') throw new Error('SESSION_BUSY: Harness 中的会话正在运行（可能刚从界面发起新轮次）')
      }
      // Cancelling queued/preflight work must not cancel an external UI turn.
      signal.addEventListener('abort', cancel, { once: true })
      dispatching.set(record.sessionId!, record)
      if (prompt !== undefined) {
        agent.followup(createUserMessage({ content: [{ type: 'text', text: prompt }], source: { kind: 'user' } } as any))
        owned.get(record.sessionId!)?.selection.activate()
      }
      sample(record, agent, state)
      timer = setInterval(() => {
        try { sample(record, agent, state) } catch { logger.warn(`monitor ${record.id}: sample failed`) }
      }, MONITOR_INTERVAL_MS)
      let detached = false
      const detachedDone = new Promise<void>(resolve => { runtime.detach = () => { detached = true; resolve() } })
      let consumed: ReturnType<typeof foldConsumedWork>
      let reason: any
      while (true) {
        await Promise.race([agent.whenIdle(), detachedDone])
        if (detached) { record.status = 'interrupted'; record.error = 'Plugin observer unloaded; live work remains with its owner'; return }
        sample(record, agent, state)
        record.result = summarize(agent.session.deriveMessages().slice(record.baseline ?? 0))
        consumed = foldConsumedWork(agent.session.snapshotEvents(record.eventBaseline ?? 0))
        reason = consumed.end?.data.reason
        const eligible = () => !signal.aborted && !unloading && !detached && record.status !== 'cancelled'
          && configVersion(snapshot()) === record.configVersion && (agent.status === undefined || agent.status === 'idle')
        if (prompt === undefined || record.transportRetries || consumed.droppedUnrun || reason?.kind !== 'error' || reason.error.code !== 'TRANSPORT' || !eligible()) break
        let backoff: ReturnType<typeof setTimeout> | undefined
        let onAbort = () => {}
        try {
          await Promise.race([detachedDone, new Promise<void>(resolve => {
            onAbort = resolve
            signal.addEventListener('abort', onAbort, { once: true })
            backoff = setTimeout(resolve, 500)
            if (signal.aborted) resolve()
          })])
        } finally { clearTimeout(backoff); signal.removeEventListener('abort', onAbort) }
        if (!eligible()) break
        record.eventBaseline = Number(agent.session.seq)
        record.transportRetries = 1
        await durable(record)
        if (!eligible()) break
        const hasProgress = !!record.result.finalText || record.result.toolCalls.length > 0
        const retryPrompt = hasProgress
          ? '请继续完成刚才的任务。请考虑已经完成的工具操作，避免重复执行。'
          : prompt
        dispatching.set(record.sessionId!, record)
        agent.followup(createUserMessage({ content: [{ type: 'text', text: retryPrompt }], source: { kind: 'user' } } as any))
        owned.get(record.sessionId!)?.selection.activate()
      }
      runtime.detach = undefined
      if (detached) { record.status = 'interrupted'; record.error = 'Plugin observer unloaded; live work remains with its owner'; return }
      record.termination = consumed.droppedUnrun
        ? { kind: 'dropped-unrun', droppedUnrun: true, ...(reason ? { consumedEnd: reason } : {}) }
        : reason ?? { kind: 'missing-turn-end' }
      if (reason?.kind === 'error') record.error = reason.error.message
      if (signal.aborted || record.status === 'cancelled') record.status = 'cancelled'
      else if (consumed.droppedUnrun) record.status = 'cancelled'
      else if (reason?.kind === 'completed') record.status = 'done'
      else if (reason?.kind === 'aborted') record.status = reason.reason.kind === 'disposed' ? 'interrupted' : 'cancelled'
      else if (reason?.kind === 'interrupted') { record.status = 'interrupted'; record.error = 'Turn interrupted before completion' }
      else if (reason?.kind === 'forked') { record.status = 'interrupted'; record.error = 'Turn closed at fork boundary' }
      else if (reason?.kind === 'error' || reason?.kind === 'blocked' || reason?.kind === 'max-tokens') {
        record.status = 'failed'
        record.error = reason.kind === 'error' ? reason.error.message : reason.kind
      } else { record.status = 'interrupted'; record.error = 'No accounting turn/end for this task' }
      delete record.progress.pendingApproval
    } finally {
      clearInterval(timer)
      signal.removeEventListener('abort', cancel)
      if (dispatching.get(record.sessionId!) === record) dispatching.delete(record.sessionId!)
      // The route was installed on this owned handle: detach it from this task's
      // signal and release the pre-step gate on cancel, failure, or success.
      const entry = owned.get(record.sessionId!)
      if (entry?.selection.taskSignal === runtime.controller.signal) entry.selection.reset()
    }
  }

  function track(record: StoredTask, work: (runtime: TaskRuntime) => Promise<void>, adopted = false): TaskRuntime {
    const sessionId = record.sessionId!
    const controller = new AbortController()
    const runtime: TaskRuntime = { done: Promise.resolve(), controller, sessionId }
    runtime.cancel = () => {
      if (ACTIVE.includes(record.status)) {
        record.status = 'cancelled'
        controller.abort(new Error('TASK_CANCELLED'))
      }
    }
    // Until follow installs its observer, unload must also stop queued work.
    runtime.detach = () => {
      if (ACTIVE.includes(record.status)) {
        record.status = 'interrupted'
        record.error = 'BRIDGE_UNLOADING'
        controller.abort(new Error(record.error))
      }
    }
    runtimes.set(record.id, runtime)
    if (unloading) runtime.detach()
    runtime.done = withSessionLock(sessionId, async () => {
      try {
        await semaphore.run(() => {
          executingSessions.set(sessionId, record.id)
          return work(runtime)
        }, controller.signal, adopted)
      } catch (error) {
        if (!controller.signal.aborted && record.status !== 'cancelled') {
          record.status = 'failed'
          record.error = error instanceof Error ? error.message : String(error)
          controller.abort(error)
        }
        logger.warn(`task ${record.id} ended status=${record.status}`)
      } finally {
        record.finishedAt ??= Date.now()
        runtime.cancel = undefined
        runtime.detach = undefined
        try { await durable(record) } catch { logger.error(`task ${record.id}: terminal state is not durable`) }
        executingSessions.delete(sessionId)
        runtimes.delete(record.id)
      }
    })
    return runtime
  }

  /** Validate at admission; resolve again after queueing, under the session lock. */
  async function launch(args: TaskArgs): Promise<StoredTask> {
    await ready
    if (unloading) throw new Error('BRIDGE_UNLOADING')
    if (args.sessionId) validateSessionId(args.sessionId)
    const initial = await resolveSelection(args.model, args.reasoningEffort, args.provider)
    if (!args.sessionId) await resolveTarget(args)
    const now = Date.now()
    const record: StoredTask = {
      id: `task-${randomUUID()}`, status: 'queued', task: args.task.slice(0, 2000), createdAt: now,
      sessionId: args.sessionId ?? `session-${randomUUID()}`,
      ...initial.selection, requestedSelection: { ...(args.provider === undefined ? {} : { provider: args.provider }), ...(args.model === undefined ? {} : { model: args.model }), ...(args.reasoningEffort === undefined ? {} : { reasoningEffort: args.reasoningEffort }) },
      effectiveSelection: null, configVersion: initial.version, configSource: 'toolbar-v2',
      progress: { steps: 0, toolCalls: 0, lastActivityAt: now },
    }
    taskStore.records.set(record.id, record)
    try { await durable(record) } catch (error) { taskStore.records.delete(record.id); throw error }
    track(record, async runtime => {
      try {
        runtime.controller.signal.throwIfAborted()
        const resolved = await resolveSelection(args.model, args.reasoningEffort, args.provider)
        runtime.controller.signal.throwIfAborted()
        const target = args.sessionId ? undefined : await resolveTarget(args)
        runtime.controller.signal.throwIfAborted()
        delete record.reasoningEffort
        Object.assign(record, resolved.selection, { configVersion: resolved.version })
        const legacyApproval = resolved.settings.newSessionPermission === 'default' ? resolved.settings.approvalMode : 'inherit'
        const agent = args.sessionId
          ? await continueAgent(args.sessionId, resolved.selection, legacyApproval, runtime.controller.signal, record.id)
          : await createAgent(args, resolved.selection, target!, resolved.settings, record.sessionId!, runtime.controller.signal)
        runtime.controller.signal.throwIfAborted()
        const reg = registry()
        if (reg.archivedSessionIds.map(String).includes(record.sessionId!)) await reg.unarchiveSession(SessionId(record.sessionId!))
        runtime.controller.signal.throwIfAborted()
        record.cwd = agent.session.header.cwd
        if (target?.workspace) record.workspace = { id: target.workspace.id, title: target.workspace.title, path: target.cwd }
        record.approval = {
          mode: approvalPolicyOf(agent.session) ?? 'unknown',
          source: legacyApproval !== 'inherit' ? 'toolbar-managed-session' : args.sessionId ? 'stored-session'
            : resolved.settings.newSessionPermission !== 'default' ? 'toolbar-new-session-preset' : 'harness-new-session-default',
          preset: c.get('permissionPresets')?.current?.(agent.session), persistentGrants: false,
          sandbox: [...agent.session.snapshotEvents()].reverse().find((e: any) => e.type === 'sandbox/mode')?.data.mode ?? c.get('shell')?.sandboxMode,
        }
        await follow(record, agent, runtime, args.task)
      } finally {
        // A failure after the handle was reused still owns the route it installed:
        // clear the task signal and release the gate the caller's pre-step may wait on.
        const entry = owned.get(record.sessionId!)
        if (entry?.selection.taskSignal === runtime.controller.signal) entry.selection.reset()
      }
    })
    return record
  }

  async function recoverTasks() {
    await taskStore.load()
    await ledger.entries()
    const claimed = new Set<string>()
    for (const record of taskStore.records.values()) {
      if (!ACTIVE.includes(record.status)) continue
      const agent = record.sessionId ? c.agents.get(SessionId(record.sessionId)) : undefined
      if (agent && record.baseline !== undefined && record.eventBaseline !== undefined && !claimed.has(record.sessionId!)) {
        validateSessionId(record.sessionId!)
        claimed.add(record.sessionId!)
        // Observe existing work without modifying another owner's route or permissions.
        // Adopted work reserves capacity before new admissions are enabled.
        track(record, runtime => follow(record, agent, runtime), true)
      } else {
        record.status = 'interrupted'
        record.error = 'Harness/插件生命周期已结束，或缺少可验证的任务边界；可使用 sessionId 显式恢复'
        record.finishedAt = Date.now()
      }
    }
    await taskStore.flush()
  }
  let startupError: string | undefined
  let readyState: 'pending' | 'ready' | 'failed' = 'pending'
  const ready = recoverTasks().then(
    () => { readyState = 'ready' },
    error => { readyState = 'failed'; startupError = 'STORAGE_RECOVERY_FAILED'; throw error },
  )
  void ready.catch(() => logger.error('STORAGE_RECOVERY_FAILED: task admission blocked'))

  function describeProgress(record: StoredTask): string {
    const minutes = Math.floor((Date.now() - (record.startedAt ?? record.createdAt)) / 60_000)
    if (record.status === 'queued') return `排队中（并发上限 ${config.maxConcurrentTasks}）`
    if (record.status === 'cancelled' && runtimes.has(record.id)) return '停止中（等待智能体排空）'
    if (record.progress.pendingApproval) return `等待你在 Harness 中审批：${record.progress.pendingApproval.toolName}`
    const last = record.progress.lastTool ? ` · 最近：${record.progress.lastTool}` : ''
    return `运行中 ${minutes} 分钟 · ${record.progress.steps} 步 · 工具调用 ${record.progress.toolCalls} 次${last}`
  }

  const compactResultOf = (result: NonNullable<StoredTask['result']>) => {
    const { toolCalls, ...summary } = result
    return { ...summary, recentTools: toolCalls.slice(-5).map(call => call.name) }
  }

  function taskView(record: StoredTask, verbose = true) {
    const idleSec = Math.round((Date.now() - record.progress.lastActivityAt) / 1000)
    const settling = record.status === 'cancelled' && runtimes.has(record.id)
    const { task, result, ...rest } = record
    const compactResult = result && compactResultOf(result)
    return {
      taskId: record.id,
      ...rest,
      ...(verbose ? { task, ...(result ? { result } : {}) } : { taskPreview: task.slice(0, 120), ...(compactResult ? { result: compactResult } : {}) }),
      ...(settling ? { settling: true } : {}),
      ...(isLive(record) ? { summary: describeProgress(record), idleSec } : {}),
    }
  }

  /**
   * Block until the task finishes, the optional timeout passes, or the client
   * gives up — never cancelling the task. Emits progress notifications so
   * the client's idle timer keeps the call alive.
   */
  async function waitFor(record: StoredTask, extra: any, timeoutSec?: number): Promise<void> {
    await waitForAny([record], extra, timeoutSec)
  }

  async function waitForAny(records: StoredTask[], extra: any, timeoutSec?: number): Promise<void> {
    // A cancelled record whose runtime is still draining is not settled: keep
    // waiting for its runtime.done so callers get the complete termination.
    if (records.some(record => !isLive(record))) return
    const waits: Promise<unknown>[] = records.flatMap(record => {
      const runtime = runtimes.get(record.id)
      return runtime ? [runtime.done] : []
    })
    if (!waits.length) return
    const token = extra?._meta?.progressToken
    let count = 0
    const tick = setInterval(() => {
      if (token === undefined) return
      void Promise.resolve(extra.sendNotification({
        method: 'notifications/progress',
        params: { progressToken: token, progress: ++count, message: records.filter(isLive).map(describeProgress).join(' | ') },
      })).catch(() => undefined)
    }, PROGRESS_INTERVAL_MS)
    let timer: ReturnType<typeof setTimeout> | undefined
    if (timeoutSec && timeoutSec > 0) waits.push(new Promise(done => { timer = setTimeout(done, timeoutSec * 1000) }))
    const signal: AbortSignal | undefined = extra?.signal
    let detachAbort = () => {}
    if (signal) waits.push(new Promise(done => {
      if (signal.aborted) { done(undefined); return }
      const onAbort = () => done(undefined)
      signal.addEventListener('abort', onAbort, { once: true })
      detachAbort = () => signal.removeEventListener('abort', onAbort)
    }))
    try {
      await Promise.race(waits)
    } finally {
      clearInterval(tick)
      clearTimeout(timer)
      detachAbort()
    }
  }

  function findTask(taskId: string): StoredTask {
    const record = taskStore.records.get(taskId)
    if (!record) throw new Error(`任务 ${taskId} 不存在或已过期（记录保留 7 天）`)
    return record
  }

  async function getSessionResult(sessionId: string, verbose = false) {
    validateSessionId(sessionId)
    const records = [...taskStore.records.values()].filter(record => record.sessionId === sessionId)
      .sort((a, b) => b.createdAt - a.createdAt)
    const terminal = records.find(record => !ACTIVE.includes(record.status) && record.result)
    if (terminal) return taskView(terminal, verbose)
    const active = records.find(record => ACTIVE.includes(record.status))
    const live = c.agents.get(SessionId(sessionId))
    const latest = active ?? records[0]
    if (live) {
      const messages = live.session.deriveMessages()
      const start = active ? (active.baseline ?? messages.length) : messages.findLastIndex((message: any) => message.role === 'user') + 1
      const result = summarize(messages.slice(start))
      const hasResult = !!result.finalText || result.toolCalls.length > 0
      const shown = hasResult ? (verbose ? result : compactResultOf(result)) : null
      return latest ? { ...taskView(latest, verbose), result: shown } : { sessionId, status: live.status ?? 'idle', result: shown }
    }
    if (latest) return { ...taskView(latest, verbose), result: null }
    const disk = await c.sessionPersistence.stat(SessionId(sessionId))
    if (disk?.header?.id === sessionId) return { sessionId, status: 'disk-only', result: null }
    throw new Error('SESSION_NOT_FOUND: 无法验证真实会话')
  }

  ctx.effect(() => () => {
    unloading = true
    // The official factory attaches created handles to the plugin's owner fiber;
    // unload drains/disposes them. Do not promise that these agents survive HMR.
    for (const [id, runtime] of runtimes) {
      const sessionId = taskStore.records.get(id)?.sessionId ?? runtime.sessionId
      if (sessionId !== undefined && owned.has(sessionId)) runtime.cancel?.()
      else runtime.detach?.()
    }
    const handles = [...owned.values()]
    owned.clear()
    return Promise.allSettled(handles.map(h => h.dispose())).then(async () => {
      await Promise.allSettled([...runtimes.values()].map(r => r.done))
      await taskStore.flush()
    })
  }, 'mcp-bridge: owned agents')

  // ---- workspaces & sessions ----------------------------------------------

  function resolveStorageRoot(): unknown {
    const sp = c.sessionPersistence
    if (typeof sp?.root === 'string') return sp.root
    if (typeof sp?.rootPath === 'string') return sp.rootPath
    if (typeof sp?.persistenceId === 'string') {
      try {
        const parsed = JSON.parse(sp.persistenceId)
        if (Array.isArray(parsed) && typeof parsed[1] === 'string') return parsed[1]
      } catch { /* ignore malformed persistenceId */ }
    }
    return sp?.root
  }

  async function requireStorageRoot() {
    // This pinned backend exposes its configured root as a JS data property
    // (`root` in 0.3 JSONL, `rootPath` / `persistenceId` in 0.4 SQLite).
    // Use it only as a refusal guard, never as a caller-controlled delete target.
    const root = resolveStorageRoot()
    const refuse = () => { throw new Error('UNSUPPORTED_SESSION_STORAGE: 仅支持已核对的 $DSH_HOME/sessions 存储根') }
    if (typeof root !== 'string') return refuse()
    try {
      const expected = await files.safe(['sessions'])
      if (!expected) return refuse()
      const actual = await realpath(root)
      if (actual !== await realpath(expected)) return refuse()
      const [left, right] = await Promise.all([stat(actual, { bigint: true }), stat(expected, { bigint: true })])
      if (!left.isDirectory() || left.dev !== right.dev || left.ino !== right.ino) return refuse()
    } catch { return refuse() }
  }

  async function requireSession(id: string, destructive = true) {
    validateSessionId(id)
    // Validate all destructive roots before asking the official reader to verify identity.
    if (destructive) { await requireStorageRoot(); await files.directory(id); await files.cache(id) }
    const snapshot = await c.sessionPersistence.stat(SessionId(id))
    const live = c.agents.get(SessionId(id))
    if (snapshot?.header?.id !== id && live?.session?.header?.id !== id) throw new Error('SESSION_NOT_FOUND: 无法验证真实会话')
    return snapshot
  }

  async function sessionTitle(id: string): Promise<string | undefined> {
    const live = c.agents.get(SessionId(id))
    const liveTitle = live ? c.get('sessionTitle')?.get?.(live.session)?.title : undefined
    if (typeof liveTitle === 'string' && liveTitle) return liveTitle
    const cache = await files.cache(id)
    try {
      const value = JSON.parse(cache ? await readFile(cache, 'utf8') : '{}')?.record?.rows?.title?.val
      if (typeof value === 'string') return value
    } catch { /* not cached */ }
    return (await ledger.get(id))?.title
  }

  async function describeSession(id: string) {
    validateSessionId(id)
    await requireStorageRoot()
    const reg = registry()
    const activity = await files.activity(id)
    const snapshot = await c.sessionPersistence.stat(SessionId(id))
    const modified = activity.updatedAt
    const liveAgent = c.agents.get(SessionId(id))
    return {
      sessionId: id,
      version: JSON.stringify([activity.version, snapshot?.revision ?? null, c.agents.get(SessionId(id))?.session?.seq ?? null, reg.archivedSessionIds.map(String).includes(id)]),
      title: await sessionTitle(id),
      mcp: (await ledger.get(id)) !== undefined,
      archived: reg.archivedSessionIds.includes(id),
      pinned: reg.pinnedSessionIds.includes(id),
      live: liveAgent !== undefined,
      owned: owned.has(id),
      liveStatus: liveAgent?.status ?? null,
      updatedAt: modified ? new Date(modified).toISOString() : undefined,
    }
  }

  async function releaseSession(id: string) {
    validateSessionId(id)
    // Reject a reservation now, not after waiting behind the task it protects.
    if (reservedSessions().has(id)) throw new Error('SESSION_BUSY: 运行中的会话不能释放')
    return withSessionLock(id, async () => {
      const liveAgent = c.agents.get(SessionId(id))
      if (liveAgent?.status === 'running' || reservedSessions().has(id)) throw new Error('SESSION_BUSY: 运行中的会话不能释放')
      const handle = owned.get(id)
      if (!handle) {
        if (liveAgent) {
          throw new Error('UNOWNED_LIVE_SESSION: 该 live 会话由 Harness 界面或其他持有方加载，插件无权强制卸载；若是本插件创建的空闲 [MCP] 会话，可直接传 sessionId 续跑，或等待 Harness 重启后再继续')
        }
        return { sessionId: id, released: false, reason: 'not-live' as const }
      }
      if (liveAgent !== handle.agent) throw new Error('SESSION_CHANGED: owned 会话已变化，请重试')
      await handle.dispose()
      if (owned.get(id) === handle) owned.delete(id)
      return { sessionId: id, released: true }
    })
  }

  async function listSessions(query: string, includeArchived: boolean) {
    const workspace = await findWorkspace(query)
    if (!workspace) throw workspaceNotFound(query)
    const rows = await Promise.all(workspace.sessionIds.map(id => describeSession(String(id))))
    return { workspace: { id: workspace.id, title: workspace.title, path: tryWorkspacePath(workspace) ?? null }, sessions: rows.filter(r => includeArchived || !r.archived) }
  }

  // ---- permanent deletion: unavailable in this pinned storage contract ----
  // stat/revision do not acquire ownership. A lease plus deleting its lock inode
  // does not fence new writers. Keep pending records unchanged; never drain them.
  const pendingDeletesFile = join(dshHome(), 'mcp-bridge', 'pending-deletes.json')
  async function pendingDiagnostics() {
    try {
      const items = await readJson<unknown>(pendingDeletesFile, () => [])
      if (!Array.isArray(items)) throw new Error('INVALID_PENDING_DELETES')
      return { state: items.length ? 'retained' as const : 'empty' as const, count: items.length, processing: false as const }
    } catch {
      return { state: 'unreadable' as const, count: null, processing: false as const, error: 'PENDING_DELETES_UNREADABLE: 旧待删除记录需人工检查；原文件未改写' }
    }
  }
  async function deleteSession(id: string): Promise<never> {
    validateSessionId(id)
    // Refuse before touching an owner, workspace, ledger, or confirmation token.
    return refusePermanentDelete()
  }

  ctx.effect(() => {
    const timer = setTimeout(() => {
      void pendingDiagnostics().then(pending => {
        if (pending.state === 'unreadable') logger.warn(pending.error!)
        else if (pending.count) logger.warn('PERMANENT_DELETE_UNSUPPORTED: pending records retained; no deletion attempted')
      })
    }, 5_000)
    return () => clearTimeout(timer)
  }, 'mcp-bridge: pending diagnostics only')

  type BatchAction = 'archive' | 'unarchive' | 'delete'
  interface BatchFilter { mcpOnly?: boolean; olderThanDays?: number; includeArchived?: boolean }

  type SessionRow = Awaited<ReturnType<typeof describeSession>>
  const previews = new Map<string, { expires: number; workspace: string; action: BatchAction; mcpOnly: boolean; targets: SessionRow[] }>()
  async function manageSessions(query: string, action: BatchAction, filter: BatchFilter, confirm: boolean, previewToken?: string) {
    if (action === 'delete' && confirm) refusePermanentDelete()
    await ready
    if (filter.olderThanDays !== undefined && (!Number.isFinite(filter.olderThanDays) || filter.olderThanDays < 0)) throw new Error('INVALID_FILTER')
    const includeArchived = action === 'unarchive' ? true : filter.includeArchived ?? action === 'delete'
    const { workspace, sessions } = await listSessions(query, includeArchived)
    const mcpOnly = filter.mcpOnly ?? true
    const cutoff = filter.olderThanDays === undefined ? undefined : Date.now() - filter.olderThanDays * 86_400_000
    let targets = sessions.filter(s =>
      (!mcpOnly || s.mcp) && (action !== 'unarchive' || s.archived) && (action !== 'archive' || !s.archived)
      && (cutoff === undefined || (s.updatedAt !== undefined && Date.parse(s.updatedAt) < cutoff)))
    for (const [key, value] of previews) if (value.expires < Date.now()) previews.delete(key)
    if (!confirm) {
      if (previews.size >= 500) throw new Error('PREVIEW_LIMIT: 请稍后重试')
      const token = randomBytes(24).toString('hex')
      previews.set(token, { expires: Date.now() + 60_000, workspace: workspace.id, action, mcpOnly, targets })
      return { workspace, action, dryRun: true, supported: action !== 'delete', mcpOnly, count: targets.length, targets, previewToken: token, expiresInSec: 60, hint: action === 'delete' ? PERMANENT_DELETE_MESSAGE : '确认这些具体 ID 后携带 previewToken 与 confirm: true；mcpOnly:false 明确包含个人会话' }
    }
    if (previewToken) {
      const preview = previews.get(previewToken)
      if (!preview || preview.expires < Date.now() || preview.workspace !== workspace.id || preview.action !== action || preview.mcpOnly !== mcpOnly) throw new Error('CONFIRMATION_EXPIRED: 请重新预览并确认')
      targets = preview.targets
      for (const target of targets) if ((await describeSession(target.sessionId)).version !== target.version) throw new Error('SESSION_CHANGED: 预览后会话发生变化，请重新确认')
      previews.delete(previewToken)
    } else if (!mcpOnly) throw new Error('CONFIRMATION_REQUIRED: 包含个人会话必须携带预览令牌')
    const results: { sessionId: string; ok: boolean; detail?: string }[] = []
    for (const target of targets) {
      try {
        await withSessionLock(target.sessionId, async () => {
          await requireSession(target.sessionId)
          if (reservedSessions().has(target.sessionId)) throw new Error('SESSION_BUSY')
          if (action === 'archive') await registry().archiveSession(SessionId(target.sessionId), { stopActivity: true })
          else await registry().unarchiveSession(SessionId(target.sessionId))
        })
        results.push({ sessionId: target.sessionId, ok: true })
      } catch (error) { results.push({ sessionId: target.sessionId, ok: false, detail: error instanceof Error ? error.message : String(error) }) }
    }
    return { workspace, action, done: results.filter(r => r.ok).length, failed: results.filter(r => !r.ok).length, results }
  }

  interface ArchiveResult {
    kind: 'auto-archive'
    schemaVersion: 1
    at: number
    days: number
    archived: number
    /** Compatibility only; automatic maintenance never deletes files. */
    deleted: 0
    skipped: { sessionId: string; reason: string }[]
    failed: { sessionId: string; detail: string }[]
    pendingDeletes: Awaited<ReturnType<typeof pendingDiagnostics>>
  }
  let archiveRun: Promise<ArchiveResult> | undefined
  let lastArchive: ArchiveResult | undefined

  // Keep the legacy entry point and configuration key, with archive-only semantics.
  function cleanupOldSessions(days: number): Promise<ArchiveResult> {
    if (!Number.isFinite(days) || days <= 0) return Promise.reject(new Error('AUTO_ARCHIVE_DISABLED: 自动归档天数必须大于 0'))
    if (archiveRun) return archiveRun
    archiveRun = (async () => {
      await ready
      const cutoff = Date.now() - days * 86_400_000
      const result: ArchiveResult = { kind: 'auto-archive', schemaVersion: 1, at: Date.now(), days, archived: 0, deleted: 0, skipped: [], failed: [], pendingDeletes: await pendingDiagnostics() }
      const localSkip = (id: string): string | undefined => {
        if (unloading || config.autoCleanupDays.get() !== days) return 'configuration-changed'
        if (registry().archivedSessionIds.map(String).includes(id)) return 'already-archived'
        if (c.agents.get(SessionId(id)) || reservedSessions().has(id)) return 'live-or-busy'
      }
      for (const [id] of await ledger.entries()) {
        try {
          validateSessionId(id)
          let reason = localSkip(id)
          if (!reason) reason = await withSessionLock(id, async () => {
            let skip = localSkip(id)
            if (skip) return skip
            if (!await ledger.get(id)) return 'not-mcp'
            await requireSession(id)
            const before = await files.activity(id)
            if (before.updatedAt === undefined || !Number.isFinite(before.updatedAt)) return 'unknown-activity'
            if (before.updatedAt >= cutoff) return 'recent-activity'
            // Revalidate after asynchronous reads. This is not a cross-process
            // lease: the official non-stopping activity check remains authoritative.
            const after = await files.activity(id)
            if (after.version !== before.version) return 'activity-changed'
            skip = localSkip(id)
            if (skip) return skip
            await registry().archiveSession(SessionId(id), { stopActivity: false })
            result.archived++
            return undefined
          })
          if (reason) result.skipped.push({ sessionId: id, reason })
        } catch {
          result.failed.push({ sessionId: id, detail: 'Archive refused: session boundary, activity, or storage validation failed' })
        }
      }
      result.at = Date.now()
      lastArchive = result
      await writeBack({ cleanupStatus: JSON.stringify(result) }).catch(() => logger.warn('AUTO_ARCHIVE_STATUS_WRITE_FAILED'))
      logger.info(`automatic archive: archived=${result.archived} skipped=${result.skipped.length} failed=${result.failed.length}; files retained`)
      return result
    })().finally(() => { archiveRun = undefined })
    return archiveRun
  }

  // ---- toolbar mailbox ------------------------------------------------------
  //
  // The client face cannot call host functions directly, so it writes a JSON
  // command into the volatile `command` field through remote.settings; the
  // host executes it on `loader/volatile-update` and answers through
  // `commandResult`. Ids are executed once, and commands older than a minute
  // (e.g. left over across a restart) are discarded.

  const NS = 'mcp-bridge'
  const COMMAND_TTL_MS = 60_000
  const handled = new Set<string>()

  interface BridgeCommand {
    id: string
    at: number
    action: 'delete-session' | 'manage-sessions' | 'cleanup-now' | 'inspect-status' | 'cancel-task' | 'release-session'
    sessionId?: string
    taskId?: string
    taskLimit?: number
    includeHistory?: boolean
    workspace?: string
    manageAction?: BatchAction
    filter?: BatchFilter
    confirm?: boolean
    previewToken?: string
  }

  type InspectStatusResult = {
    fetchedAt: number
    counts: {
      total: number
      active: number
      queued: number
      running: number
      waitingApproval: number
      retriedActive: number
      interrupted: number
      failed: number
      ownedIdle: number
      ownedTotal: number
    }
    tasks: ReturnType<typeof inspectTask>[]
    ownedSessions: Awaited<ReturnType<typeof inspectOwnedSessions>>
    doctor: Awaited<ReturnType<typeof inspectDoctor>>
  }

  function preview(value: string, limit: number): string {
    const line = value.trim().replace(/\s+/g, ' ')
    if (line.length <= limit) return line
    const characters = Array.from(line)
    return characters.length <= limit ? line : characters.slice(0, limit - 1).join('') + '…'
  }

  function inspectTask(record: StoredTask, fetchedAt: number) {
    const active = ACTIVE.includes(record.status)
    const hasRuntime = runtimes.has(record.id)
    const { steps, toolCalls, lastTool, lastText, lastActivityAt, pendingApproval } = record.progress
    return {
      taskId: record.id,
      status: record.status,
      settling: record.status === 'cancelled' && hasRuntime,
      cancellable: active && hasRuntime,
      taskPreview: preview(record.task, 96),
      sessionId: record.sessionId,
      workspaceTitle: record.workspace?.title,
      provider: record.provider,
      model: record.model,
      reasoningEffort: record.reasoningEffort,
      createdAt: record.createdAt,
      startedAt: record.startedAt,
      finishedAt: record.finishedAt,
      idleSec: active ? Math.max(0, Math.round((fetchedAt - lastActivityAt) / 1000)) : undefined,
      transportRetries: record.transportRetries ?? 0,
      durability: record.durability,
      progress: {
        steps, toolCalls, lastTool, lastActivityAt,
        lastTextPreview: lastText === undefined ? undefined : preview(lastText, 120),
        pendingApproval: pendingApproval && {
          toolName: pendingApproval.toolName,
          reason: pendingApproval.reason === undefined ? undefined : preview(pendingApproval.reason, 120),
        },
      },
      summary: active || (record.status === 'cancelled' && hasRuntime) ? describeProgress(record) : undefined,
      error: record.error === undefined ? undefined : preview(record.error, 160),
    }
  }

  async function inspectOwnedSessions() {
    const details = await Promise.all([...owned].reverse().map(async ([id, handle]) => {
      const [title, activity] = await Promise.all([
        sessionTitle(id).catch(() => undefined),
        files.activity(id).catch(() => undefined),
      ])
      return { id, handle, title: title ?? id, updatedAt: activity?.updatedAt }
    }))
    const busyIds = reservedSessions()
    const workspaces = registry().list()
    return details.filter(({ id, handle }) => owned.get(id) === handle).map(({ id, title, updatedAt }) => {
      const liveStatus = c.agents.get(SessionId(id))?.status ?? null
      const busy = busyIds.has(id) || liveStatus === 'running'
      return {
        sessionId: id,
        title,
        workspaceTitle: workspaces.find(workspace => workspace.sessionIds.includes(id))?.title,
        liveStatus,
        busy,
        releasable: !busy,
        updatedAt,
      }
    })
  }

  function doctorReport() {
    return collectDoctorReport({
      runtime: {
        bridgeVersion: BRIDGE_PACKAGE.version,
        nodeVersion: process.version,
        dshVersion: DSH_RUNTIME_VERSION,
      },
      enabled: config.enabled.get(),
      pipePath: config.pipePath || defaultPipePath(),
      httpEnabled: config.httpEnabled,
      httpEndpoint: endpoint.http,
      endpointFile,
      tokenFile: config.authTokenFile || join(dshHome(), 'harness-mcp-token.txt'),
      dshHome: dshHome(),
      sessionsRoot: resolveStorageRoot(),
      startupError,
      storageError: taskStore.error,
      readyState,
      requireStorageRoot,
      ledgerEntries: () => ledger.entries(),
      liveAgentIds: () => (c.agents?.list?.() ?? []).map((a: any) => String(a.id)),
      ownedIds: () => [...owned.keys()],
      tasks: () => taskStore.records.values(),
      catalog,
      approvalAvailable: typeof c.get('approval')?.effectivePolicy === 'function' || typeof c.get('approval')?.overrideOf === 'function',
      permissionPresetsAvailable: typeof c.get('permissionPresets')?.current === 'function',
      defaultPreset: c.get('permissionPresets')?.defaultPreset ?? null,
      pendingDeletes: pendingDiagnostics,
    })
  }

  async function inspectDoctor() {
    const [report, token] = await Promise.all([doctorReport(), tokenReady.catch(() => undefined)])
    const { storage, transport, models, services, pendingDeletes } = report
    const paths = new Map<string, string>()
    for (const [path, label] of [
      [storage.dshHome, '<dsh-home>'],
      [storage.sessionsRoot, '<sessions-root>'],
      [transport.pipePath, '<pipe>'],
      [transport.endpointFile, '<endpoint.json>'],
      [transport.tokenFile, '<token-file>'],
    ] as const) {
      if (!path) continue
      paths.set(path, label)
      paths.set(resolve(path), label)
    }
    const windows = process.platform === 'win32'
    const escapePattern = (value: string) => value.replace(/[|\\{}()[\]^$+*?.]/g, '\\$&')
    const replacements = [...paths].sort(([a], [b]) => b.length - a.length).map(([path, label]) => {
      const pattern = windows ? path.split(/[\\/]/).map(escapePattern).join('[\\\\/]') : escapePattern(path)
      return { pattern: new RegExp(pattern, windows ? 'gi' : 'g'), label }
    })
    const secret = token?.toString()
    function redact(value: string): string {
      for (const { pattern, label } of replacements) value = value.replace(pattern, label)
      if (secret) value = value.replaceAll(secret, '<token>')
      // Diagnostics from external services can mention paths outside the configured roots.
      return value
        .replace(/(['"\x60])(?:[A-Za-z]:[\\/]|\\\\|\/(?!\/))[^'"\x60\r\n]*\1/g, '$1<path>$1')
        .replace(/(^|[\s(：])(?:[A-Za-z]:[\\/]|\\\\|\/(?!\/))[^\s'"\x60),;]+/g, '$1<path>')
    }
    const redactOptional = (value?: string) => value === undefined ? undefined : redact(value)
    return {
      status: report.status,
      issues: report.issues.map(redact),
      ...(report.runtime ? { runtime: report.runtime } : {}),
      enabled: report.enabled,
      readyState: report.readyState,
      startupError: report.startupError === null ? null : redact(report.startupError),
      storageError: report.storageError === null ? null : redact(report.storageError),
      storage: {
        rootValid: storage.rootValid,
        rootError: redactOptional(storage.rootError),
        sessionsRootConfigured: storage.sessionsRoot !== null,
      },
      transport: {
        pipeConfigured: !!transport.pipePath,
        endpointReadable: transport.endpointReadable,
        tokenPresent: transport.tokenPresent,
        tokenError: redactOptional(transport.tokenError),
        httpEnabled: transport.httpEnabled,
        httpEndpoint: redactOptional(transport.httpEndpoint),
      },
      sessions: report.sessions,
      models: {
        ok: models.ok,
        providers: models.providers,
        models: models.models,
        failedProviders: models.failedProviders.map(({ id, name, message }) => ({ id: redact(id), name: redact(name), message: redact(message) })),
        error: redactOptional(models.error),
      },
      services: {
        approvalAvailable: services.approvalAvailable,
        permissionPresetsAvailable: services.permissionPresetsAvailable,
        defaultPreset: services.defaultPreset === null ? null : redact(services.defaultPreset),
      },
      pendingDeletes: {
        state: pendingDeletes.state,
        count: pendingDeletes.count,
        processing: pendingDeletes.processing,
        error: redactOptional(pendingDeletes.error),
      },
    }
  }

  async function inspectStatus(taskLimit: number, includeHistory: boolean): Promise<InspectStatusResult> {
    const [doctor, ownedSessions] = await Promise.all([inspectDoctor(), inspectOwnedSessions()])
    const fetchedAt = Date.now()
    const records = [...taskStore.records.values()]
    const active = records.filter(record => ACTIVE.includes(record.status))
    const countStatus = (status: StoredTask['status']) => records.filter(record => record.status === status).length
    const rank: Partial<Record<StoredTask['status'], number>> = { waiting_approval: 3, running: 2, queued: 1 }
    return {
      fetchedAt,
      counts: {
        total: records.length,
        active: active.length,
        queued: countStatus('queued'),
        running: countStatus('running'),
        waitingApproval: countStatus('waiting_approval'),
        retriedActive: active.filter(record => (record.transportRetries ?? 0) > 0).length,
        interrupted: countStatus('interrupted'),
        failed: countStatus('failed'),
        ownedIdle: ownedSessions.filter(session => !session.busy).length,
        ownedTotal: ownedSessions.length,
      },
      tasks: (includeHistory ? records : active)
        .sort((a, b) => (rank[b.status] ?? 0) - (rank[a.status] ?? 0) || b.createdAt - a.createdAt)
        .slice(0, taskLimit)
        .map(record => inspectTask(record, fetchedAt)),
      ownedSessions,
      doctor,
    }
  }

  async function writeBack(patch: Record<string, string>) {
    const settings = c.get('settings')
    if (!settings) {
      logger.warn('settings service unavailable; toolbar command result dropped')
      return
    }
    // We usually react to the toolbar's own settings write, i.e. from inside its
    // HMR transaction (an AsyncLocalStorage context that timers and promises
    // inherit). Writing from there throws "HMR transactions cannot be nested";
    // stepping out lets our edit queue behind the toolbar's, as Harness's own
    // watchConfig does.
    const hmr = c.get('hmr') as { executing?: { exit<T>(fn: () => T): T } } | undefined
    const write = () => settings.update(NS, patch)
    await (hmr?.executing?.exit ? hmr.executing.exit(write) : write())
  }

  async function runCommand(command: BridgeCommand): Promise<unknown> {
    switch (command.action) {
      case 'delete-session':
        if (!command.sessionId) throw new Error('缺少 sessionId')
        return deleteSession(command.sessionId)
      case 'manage-sessions':
        if (!command.workspace || !command.manageAction) throw new Error('缺少 workspace 或 action')
        return manageSessions(command.workspace, command.manageAction, command.filter ?? {}, command.confirm === true, command.previewToken)
      case 'cleanup-now': {
        const days = config.autoCleanupDays.get()
        if (days <= 0) throw new Error('AUTO_ARCHIVE_DISABLED: 自动归档已关闭（0 天）')
        return cleanupOldSessions(days)
      }
      case 'inspect-status': {
        await ready.catch(() => undefined)
        const limit = command.taskLimit
        const taskLimit = typeof limit === 'number' && Number.isFinite(limit)
          ? Math.min(30, Math.max(1, Math.floor(limit)))
          : 15
        return inspectStatus(taskLimit, command.includeHistory !== false)
      }
      case 'cancel-task': {
        if (typeof command.taskId !== 'string' || !command.taskId.trim()) throw new Error('缺少 taskId')
        await ready.catch(() => undefined)
        const record = taskStore.records.get(command.taskId.trim())
        if (!record) throw new Error('TASK_NOT_FOUND: 任务不存在或已过期')
        const cancelled = ACTIVE.includes(record.status)
        if (cancelled) {
          runtimes.get(record.id)?.cancel?.()
          await durable(record)
        }
        return {
          taskId: record.id,
          cancelled,
          status: record.status,
          settling: runtimes.has(record.id),
          ...(cancelled ? {} : { reason: 'already-terminal' }),
        }
      }
      case 'release-session':
        if (typeof command.sessionId !== 'string' || !command.sessionId.trim()) throw new Error('缺少 sessionId')
        await ready.catch(() => undefined)
        return releaseSession(command.sessionId.trim())
      default:
        throw new Error(`未知命令 ${(command as { action?: string }).action}`)
    }
  }

  async function handleCommand() {
    const raw = config.command.get()
    if (!raw) return
    let command: BridgeCommand
    try { command = JSON.parse(raw) } catch { return }
    if (!command?.id || handled.has(command.id)) return
    handled.add(command.id)
    logger.info(`toolbar command ${command.id} ${command.action}`)
    if (Date.now() - Number(command.at ?? 0) > COMMAND_TTL_MS) {
      await writeBack({ command: '' }).catch(() => undefined)
      return
    }
    let reply: Record<string, unknown>
    try {
      reply = { id: command.id, ok: true, result: await runCommand(command) }
    } catch (error) {
      reply = { id: command.id, ok: false, error: error instanceof Error ? error.message : String(error) }
    }
    await writeBack({ ...(config.command.get() === raw ? { command: '' } : {}), commandResult: JSON.stringify(reply) })
      .then(() => logger.info(`toolbar command ${command.id} answered ok=${String(reply.ok)}`))
      .catch(error => logger.error(`toolbar reply failed: ${error instanceof Error ? error.stack : String(error)}`))
  }

  ctx.on('loader/volatile-update' as any, () => {
    void handleCommand().catch(() => logger.warn('COMMAND_HANDLER_FAILED'))
  })
  ctx.effect(() => {
    const poll = setInterval(() => { void handleCommand().catch(() => logger.warn('COMMAND_HANDLER_FAILED')) }, 1_000)
    return () => clearInterval(poll)
  }, 'mcp-bridge: mailbox poll')
  ctx.effect(() => {
    const run = () => {
      const days = config.autoCleanupDays.get()
      if (!unloading && Number.isFinite(days) && days > 0) void cleanupOldSessions(days).catch(() => logger.warn('AUTO_ARCHIVE_FAILED: no permanent deletion attempted'))
    }
    const initial = setTimeout(run, 30_000)
    const periodic = setInterval(run, 6 * 60 * 60 * 1000)
    return () => { clearTimeout(initial); clearInterval(periodic) }
  }, 'mcp-bridge: automatic archive')

  // The toolbar is this plugin's UI; keep the internal mailbox fields off the auto-generated settings page.
  ctx.effect(() => c.get('settings')?.configure?.({ auto: false }) ?? (() => undefined), 'mcp-bridge: settings page')

  // ---- MCP surface ---------------------------------------------------------

  async function status() {
    const mode = config.mode.get()
    const fallback = defaultSelection()
    const preferred = config.defaultWorkspace.get()
    const workspace = preferred ? await findWorkspace(preferred) : undefined
    return {
      enabled: config.enabled.get(),
      mode,
      autoApprove: false,
      legacyAutoApproveIgnored: config.autoApprove.get(),
      approvalMode: snapshot().approvalMode,
      permanentDeletion: { supported: PERMANENT_DELETE_SUPPORTED, reason: PERMANENT_DELETE_MESSAGE, pendingProcessing: false, pending: await pendingDiagnostics() },
      // Legacy field retained; true now means archive-only maintenance.
      automaticCleanupActive: Number.isFinite(config.autoCleanupDays.get()) && config.autoCleanupDays.get() > 0,
      automaticArchive: { enabled: Number.isFinite(config.autoCleanupDays.get()) && config.autoCleanupDays.get() > 0, days: config.autoCleanupDays.get(), action: 'archive', stopActivity: false, running: !!archiveRun, lastResult: lastArchive ?? null },
      newSessionPermission: snapshot().newSessionPermission,
      harnessDefaultPermission: c.get('permissionPresets')?.defaultPreset ?? null,
      persistentAuthorizationSupported: false,
      providerAllowOverrides: snapshot().providerAllowOverrides,
      configVersion: configVersion(snapshot()), configSource: 'toolbar-v2',
      startupError, storageError: taskStore.error,
      defaultWorkspace: workspace ? { id: workspace.id, title: workspace.title, path: tryWorkspacePath(workspace) ?? null } : null,
      ...(mode === 'single'
        ? { model: { provider: config.singleProvider.get() || fallback?.provider, model: config.singleModel.get() || fallback?.model, reasoningEffort: config.singleEffort.get() || null } }
        : { provider: config.providerId.get() || fallback?.provider, defaultModel: config.providerDefaultModel.get() || null, defaultReasoningEffort: config.providerDefaultEffort.get() || null }),
    }
  }

  async function listModels() {
    const cat = await catalog()
    const fallback = defaultSelection()
    if (config.mode.get() === 'single') {
      const provider = config.singleProvider.get() || fallback?.provider
      const model = config.singleModel.get() || fallback?.model
      const entry = provider && model ? findModel(cat, provider, model) : undefined
      return { mode: 'single', locked: true, provider, models: entry ? [entry] : [], reasoningEffort: config.singleEffort.get() || null }
    }
    const provider = config.providerId.get() || fallback?.provider
    const group = cat.groups.find(g => g.id === provider)
    const overrides = config.providerAllowOverrides?.get() ?? false
    const defaultModel = config.providerDefaultModel.get() || group?.models[0]?.id
    return { mode: 'provider', locked: !overrides, providerAllowOverrides: overrides, provider, defaultModel, models: (group?.models ?? []).filter(m => overrides || m.id === defaultModel) }
  }

  const taskShape = {
    task: z.string().describe('交给 Harness 智能体执行的完整任务描述'),
    workspace: z.string().optional().describe('仅当用户明确指定工作区或目录时才传（工作区 id、名称或目录路径）。不要用你自己的当前工作目录填充；不传则使用用户在 Harness 工具栏设置的默认工作区。'),
    sessionId: z.string().optional().describe('继续一个已有会话（来自之前结果的 sessionId）'),
    provider: z.string().optional().describe('供应商始终由工具栏锁定；通常省略，冲突返回 CONFIG_CONFLICT'),
    model: z.string().optional().describe('通常省略。仅用户明确要求且工具栏允许选择时填写；后端冲突返回 CONFIG_CONFLICT，不发送模型请求'),
    reasoningEffort: z.string().optional().describe('通常省略。仅用户明确要求且允许覆盖时填写；不得自行猜测或覆盖右下角配置'),
    title: z.string().optional().describe('新会话标题（自动加 [MCP] 前缀）'),
  }

  async function guarded<T>(fn: () => Promise<T>) {
    if (!config.enabled.get()) return failure('DeepSeek Harness MCP 已在 Harness 右下角工具栏关闭')
    try { await ready; if (unloading) throw new Error('BRIDGE_UNLOADING'); return text(await fn()) } catch (error) {
      return failure(error instanceof Error ? error.message : String(error))
    }
  }

  function buildServer(): McpServer {
    const server = new McpServer({ name: BRIDGE_PACKAGE.name, version: BRIDGE_PACKAGE.version })
    server.tool('harness_status', '查看 Harness MCP 桥接状态：开关、模式、锁定模型/供应商、默认工作区、自动批准', {}, async () => {
      try { return text(await status()) } catch (error) { return failure(String(error)) }
    })
    server.tool('bridge_doctor', '运行只读健康自检：核查存储根目录、管道/令牌、账本与 live 会话状态、模型目录与服务依赖（不输出密钥）', {}, async () => {
      try {
        await ready.catch(() => undefined)
        return text(await doctorReport())
      } catch (error) {
        return failure(error instanceof Error ? error.message : String(error))
      }
    })
    server.tool('list_models', '列出当前允许使用的模型和推理等级（单模型模式只有锁定的那一个）', {}, () => guarded(listModels))
    server.tool('list_workspaces', '列出 Harness 的全部工作区', {}, () => guarded(async () => {
      const preferred = config.defaultWorkspace.get()
      return registry().list().map(w => ({ id: w.id, title: w.title, path: tryWorkspacePath(w) ?? null, sessions: w.sessionIds.length, isDefault: w.id === preferred }))
    }))
    server.tool('list_sessions', '列出某个工作区的会话', {
      workspace: z.string().describe('工作区 id、名称或路径'),
      includeArchived: z.boolean().optional(),
    }, ({ workspace, includeArchived }) => guarded(() => listSessions(workspace, includeArchived ?? false)))
    server.tool('release_session', '释放本插件拥有的空闲 live 会话；不关闭或接管其他组件拥有的会话', { sessionId: z.string() },
      ({ sessionId }) => guarded(() => releaseSession(sessionId)))
    server.tool('run_task',
      '让 Harness 智能体执行任务并阻塞等待结果；客户端超时或断连不会取消后台任务。'
      + '期间每 30 秒发送进度通知（含是否正在 Harness 中等待审批）。'
      + '适合短任务或已放宽单次调用超时的客户端；预计耗时超过 2–3 分钟时建议改用 start_task 配合 wait_task。'
      + '若等待被客户端超时中断，可通过 list_tasks 找回 taskId 后调 wait_task 继续等待，勿用 get_task 反复轮询。',
      { ...taskShape, verbose: z.boolean().optional() },
      (args, extra) => guarded(async () => {
        const record = await launch(args)
        await waitFor(record, extra)
        return taskView(record, args.verbose ?? true)
      }))
    server.tool('start_task', '在后台启动 Harness 任务并立即返回 taskId（推荐用于长任务或存在单次调用超时限制的客户端）。之后用 wait_task 分段阻塞等待结果，不要用 get_task 反复轮询', taskShape,
      args => guarded(async () => taskView(await launch(args))))
    server.tool('wait_task', '阻塞等待任务完成并返回结果；超时或断连不会取消后台任务，可用同一 taskId 再次 wait_task。建议传入低于客户端单次调用超时的 timeoutSec（如默认 180 秒超时的客户端传 150，通常不超过 300）；省略则一直等待', {
      taskId: z.string(),
      timeoutSec: z.number().optional().describe('单次等待上限（秒）。建议设在客户端调用超时之内（如 150–300）；超时不取消任务，可用同一 taskId 再次 wait_task'),
      verbose: z.boolean().optional(),
    }, ({ taskId, timeoutSec, verbose }, extra) => guarded(async () => {
      const record = findTask(taskId)
      await waitFor(record, extra, timeoutSec)
      return { ...taskView(record, verbose ?? true), ...(isLive(record) ? { nextAction: 'wait_task' } : {}) }
    }))
    server.tool('get_task', '立即返回任务当前状态与进度（不等待）', { taskId: z.string(), verbose: z.boolean().optional() },
      ({ taskId, verbose }) => guarded(async () => taskView(findTask(taskId), verbose ?? true)))
    server.tool('wait_any', '阻塞等待多个任务中的任一任务结束并返回结果，其余任务继续在后台运行；超时或断连不会取消后台任务。建议传入低于客户端调用超时的 timeoutSec（如 150–300），全部未完成时返回 timedOut: true 与 nextAction: "wait_any"', {
      taskIds: z.array(z.string()).min(1), timeoutSec: z.number().optional().describe('单次等待上限（秒），建议设在客户端调用超时之内（如 150–300）'), verbose: z.boolean().optional(),
    }, ({ taskIds, timeoutSec, verbose }, extra) => guarded(async () => {
      const records = [...new Set(taskIds)].map(findTask)
      await waitForAny(records, extra, timeoutSec)
      const completed = records.filter(record => !isLive(record))
      const pending = records.filter(isLive).map(record => ({
        taskId: record.id, status: record.status, sessionId: record.sessionId, workspace: record.workspace,
        summary: describeProgress(record), idleSec: Math.round((Date.now() - record.progress.lastActivityAt) / 1000),
        ...(record.status === 'cancelled' && runtimes.has(record.id) ? { settling: true } : {}),
      }))
      return { timedOut: completed.length === 0, completed: completed.map(record => taskView(record, verbose ?? false)), pending,
        ...(completed.length === 0 ? { nextAction: 'wait_any' } : {}) }
    }))
    server.tool('get_session_result', '只读查询会话最近的任务结果或当前状态', { sessionId: z.string(), verbose: z.boolean().optional() },
      ({ sessionId, verbose }) => guarded(() => getSessionResult(sessionId, verbose ?? false)))
    server.tool('list_tasks', '列出最近的 MCP 任务（用于连接中断后找回 taskId；支持按状态筛选，如 interrupted）', {
      activeOnly: z.boolean().optional().describe('只列出还在排队、运行或等待审批的任务'),
      status: z.array(z.enum(['queued', 'running', 'waiting_approval', 'done', 'failed', 'cancelled', 'interrupted'])).optional().describe('按任务状态筛选（可多选，例如 ["interrupted", "failed"]）'),
      limit: z.number().optional(),
    }, ({ activeOnly, status: statuses, limit }) => guarded(async () => [...taskStore.records.values()]
      .filter(r => (!activeOnly || ACTIVE.includes(r.status)) && (!statuses?.length || statuses.includes(r.status)))
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, limit ?? 20)
      .map(r => ({
        taskId: r.id, status: r.status, task: r.task.slice(0, 80), sessionId: r.sessionId, workspace: r.workspace?.title,
        createdAt: new Date(r.createdAt).toISOString(),
        ...(r.status === 'cancelled' && runtimes.has(r.id) ? { settling: true } : {}),
        ...(isLive(r) ? { summary: describeProgress(r) } : {}),
      }))))
    server.tool('cancel_task', '取消任务（停止 Harness 中正在执行的智能体）', { taskId: z.string() }, ({ taskId }) => guarded(async () => {
      const record = findTask(taskId)
      if (ACTIVE.includes(record.status)) {
        runtimes.get(taskId)?.cancel?.()
        await durable(record)
      }
      return taskView(record)
    }))
    server.tool('delete_session', '该版缺少跨进程安全删除接口；confirm:false 可预览，永久删除执行始终拒绝，请使用归档', {
      sessionId: z.string(),
      confirm: z.boolean().describe('false 为只读预览；true 在当前版本返回 PERMANENT_DELETE_UNSUPPORTED'),
    }, ({ sessionId, confirm }) => guarded(async () => {
      if (!confirm) return { dryRun: true, session: await describeSession(sessionId), supported: false, hint: PERMANENT_DELETE_MESSAGE }
      return deleteSession(sessionId)
    }))
    server.tool('manage_sessions', '批量归档 / 取消归档某工作区的会话；不带 confirm:true 时只预览。delete 仅可预览，执行返回 PERMANENT_DELETE_UNSUPPORTED', {
      workspace: z.string().describe('工作区 id、名称或路径'),
      action: z.enum(['archive', 'unarchive', 'delete']),
      mcpOnly: z.boolean().default(true).describe('默认 true，仅 MCP 会话；显式 false 包含个人会话，必须先预览并确认'),
      olderThanDays: z.number().optional().describe('只处理最后修改早于 N 天的会话'),
      includeArchived: z.boolean().optional().describe('删除时默认包含已归档会话'),
      confirm: z.boolean().optional(),
      previewToken: z.string().optional().describe('绑定预览的具体 ID 和版本；不能授权永久删除，delete 执行始终拒绝'),
    }, ({ workspace, action, confirm, previewToken, ...filter }) => guarded(() => manageSessions(workspace, action, filter, confirm === true, previewToken)))
    return server
  }

  // ---- transports ------------------------------------------------------------

  const tokenReady = loadToken(config.authTokenFile, logger).then(value => Buffer.from(value))

  function tokenMatches(given: string, token: Buffer): boolean {
    const candidate = Buffer.from(given)
    return candidate.length === token.length && timingSafeEqual(candidate, token)
  }

  const endpointFile = join(dshHome(), 'mcp-bridge', 'endpoint.json')
  const endpoint: { pipe?: string; protocol: string; http?: string; pid: number } = { pid: process.pid, protocol: PIPE_PROTOCOL }
  // The pipe server and the HTTP server both publish here. Writing `${endpointFile}.tmp`
  // concurrently loses one endpoint or fails ENOENT on rename, so serialize.
  let endpointWrites: Promise<void> = Promise.resolve()
  const publishEndpoint = () => {
    const write = endpointWrites.then(async () => {
      await mkdir(join(dshHome(), 'mcp-bridge'), { recursive: true })
      await writeFile(`${endpointFile}.tmp`, JSON.stringify(endpoint, null, 2))
      await rename(`${endpointFile}.tmp`, endpointFile)
    })
    endpointWrites = write.catch(() => undefined)
    return write
  }

  // Standard TLS 1.3 with mutually pinned signing keys works in Electron's
  // BoringSSL too. Both pins derive from the token, which is never transmitted.
  ctx.effect(() => {
    const path = config.pipePath || defaultPipePath()
    const sockets = new Set<net.Socket>()
    let server: tls.Server | undefined
    let disposed = false
    const listen = async () => {
      const identity = createPipeIdentity(await tokenReady, 'server')
      if (disposed) return
      server = tls.createServer({ ...identity.options, handshakeTimeout: 10_000 }, socket => {
        socket.on('error', () => socket.destroy())
        if (!identity.verifyPeer(socket)) { socket.destroy(); return }
        socket.pause()
        const mcp = buildServer()
        socket.on('close', () => { void mcp.close() })
        void mcp.connect(new StdioServerTransport(socket, socket)).then(() => socket.resume()).catch(() => socket.destroy())
      })
      server.on('connection', raw => {
        sockets.add(raw)
        raw.on('close', () => sockets.delete(raw))
        raw.on('error', () => raw.destroy())
      })
      server.on('tlsClientError', (_error, socket) => socket.destroy())
      server.on('error', (error: NodeJS.ErrnoException) => {
        logger.error(error.code === 'EADDRINUSE'
          ? `管道 ${path} 已被占用（是否有另一个 Harness 实例在运行？）`
          : `pipe server error: ${String(error)}`)
      })
      if (process.platform !== 'win32') {
        await mkdir(join(path, '..'), { recursive: true })
        // A stale socket file from a crash would block listen(); a live owner still answers connect().
        const alive = await new Promise<boolean>(done => {
          const probe = net.connect(path, () => { probe.destroy(); done(true) })
          probe.on('error', () => done(false))
        })
        if (alive) {
          logger.error(`socket ${path} 已被另一个进程使用`)
          return
        }
        await removeStaleSocket(path)
      }
      if (disposed) return
      server.listen(path, () => {
        logger.info(`MCP pipe listening on ${path}`)
        endpoint.pipe = path
        void publishEndpoint().catch(error => logger.warn(`write endpoint failed: ${String(error)}`))
      })
    }
    void listen().catch(error => {
      const message = error instanceof Error ? error.message : String(error)
      // Keep the refusal reason (e.g. a non-socket file at the socket path) visible.
      logger.error(message.startsWith('REFUSING_TO_REMOVE_NON_SOCKET') ? message : 'PIPE_START_FAILED')
    })
    return () => {
      disposed = true
      for (const socket of sockets) socket.destroy()
      server?.close(() => undefined)
    }
  }, 'mcp-bridge: pipe server')

  // Optional: Streamable HTTP for clients without stdio support. Off by default.
  ctx.effect(() => {
    if (!config.httpEnabled) return () => undefined
    const server = http.createServer(async (req, res) => {
      const reply = (code: number, message: string) => {
        res.writeHead(code, { 'content-type': 'application/json' })
        res.end(JSON.stringify({ jsonrpc: '2.0', error: { code: -32000, message }, id: null }))
      }
      try {
        const header = req.headers.authorization ?? ''
        if (!tokenMatches(header.startsWith('Bearer ') ? header.slice(7).trim() : '', await tokenReady)) return reply(401, 'unauthorized')
        // This optional transport is always a local endpoint: refuse cross-origin
        // browser calls and DNS-rebinding Host headers before any MCP work.
        const origin = req.headers.origin
        if (origin !== undefined && !isLoopbackOrigin(origin)) return reply(403, 'forbidden origin')
        const host = req.headers.host
        if (host !== undefined && isLoopbackHostname(config.host) && !isLoopbackHostname(hostnameOf(host) ?? '')) return reply(403, 'forbidden host')
        if (new URL(req.url ?? '/', 'http://localhost').pathname !== '/mcp') return reply(404, 'not found')
        if (req.method !== 'POST') return reply(405, 'method not allowed (stateless server)')
        const mcp = buildServer()
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined })
        res.on('close', () => { void transport.close(); void mcp.close() })
        await mcp.connect(transport)
        await transport.handleRequest(req, res)
      } catch (error) {
        logger.warn('HTTP_REQUEST_FAILED')
        if (!res.headersSent) reply(500, 'HTTP_REQUEST_FAILED')
      }
    })
    server.on('error', (error: NodeJS.ErrnoException) => {
      logger.error(error.code === 'EADDRINUSE'
        ? `HTTP 端口 ${config.port} 已被占用，HTTP 端点未启动（本地管道不受影响）。可在配置里改 port。`
        : `HTTP server error: ${String(error)}`)
    })
    server.listen(config.port, config.host, () => {
      endpoint.http = `http://${config.host}:${config.port}/mcp`
      logger.info(`MCP HTTP listening on ${endpoint.http}`)
      void publishEndpoint().catch(() => undefined)
    })
    return () => {
      server.closeAllConnections?.()
      server.close()
      delete endpoint.http
    }
  }, 'mcp-bridge: http server')
}
