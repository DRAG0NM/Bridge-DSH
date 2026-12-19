/** Read-only self-diagnostics for the MCP bridge host without exposing secret material. */
import { readFile } from 'node:fs/promises'
import type { Catalog } from './catalog.ts'
import type { LedgerEntry } from './ledger.ts'
import { ACTIVE, type StoredTask } from './tasks.ts'

export interface DoctorRuntimeInfo {
  bridgeVersion: string
  nodeVersion: string
  dshVersion: string | null
}

export interface DoctorDependencies {
  runtime?: DoctorRuntimeInfo
  enabled: boolean
  pipePath: string
  httpEnabled: boolean
  httpEndpoint?: string
  endpointFile: string
  tokenFile: string
  dshHome: string
  sessionsRoot: unknown
  startupError?: string
  storageError?: unknown
  readyState: 'pending' | 'ready' | 'failed'
  requireStorageRoot: () => Promise<void>
  ledgerEntries: () => Promise<[string, LedgerEntry][]>
  liveAgentIds: () => string[]
  ownedIds: () => string[]
  tasks: () => Iterable<StoredTask>
  catalog: () => Promise<Catalog>
  approvalAvailable: boolean
  permissionPresetsAvailable: boolean
  defaultPreset: string | null
  pendingDeletes: () => Promise<{ state: string; count: number | null; processing: boolean; error?: string }>
}

/** Collect a structured diagnostic snapshot for `bridge_doctor`. */
export async function collectDoctorReport(deps: DoctorDependencies) {
  const issues: string[] = []
  if (!deps.enabled) issues.push('MCP 桥接开关当前关闭（enabled=false）')
  if (deps.startupError) issues.push(`启动恢复失败：${deps.startupError}`)
  if (deps.storageError) issues.push(`任务存储写回异常：${String(deps.storageError)}`)

  let rootValid = true
  let rootError: string | undefined
  try {
    await deps.requireStorageRoot()
  } catch (error) {
    rootValid = false
    rootError = error instanceof Error ? error.message : String(error)
    issues.push(`会话存储根目录校验失败：${rootError}`)
  }

  let endpointReadable = false
  let endpoint: unknown
  try {
    endpoint = JSON.parse(await readFile(deps.endpointFile, 'utf8'))
    endpointReadable = true
  } catch {
    issues.push(`未读取到端点描述文件：${deps.endpointFile}`)
  }

  let tokenPresent = false
  let tokenError: string | undefined
  try {
    const raw = (await readFile(deps.tokenFile, 'utf8')).trim()
    tokenPresent = raw.length > 0
    if (!tokenPresent) {
      tokenError = 'TOKEN_EMPTY'
      issues.push(`令牌文件为空：${deps.tokenFile}`)
    }
  } catch (error) {
    tokenError = error instanceof Error ? error.message : String(error)
    issues.push(`无法读取令牌文件：${deps.tokenFile}`)
  }

  let ledgerCount = 0
  let ledgerIds = new Set<string>()
  try {
    const entries = await deps.ledgerEntries()
    ledgerCount = entries.length
    ledgerIds = new Set(entries.map(([id]) => id))
  } catch (error) {
    issues.push(`读取会话账本失败：${error instanceof Error ? error.message : String(error)}`)
  }

  const liveIds = deps.liveAgentIds()
  const ownedSet = new Set(deps.ownedIds())
  const ownedLiveCount = liveIds.filter(id => ownedSet.has(id)).length
  const unownedLedgerLiveCount = liveIds.filter(id => !ownedSet.has(id) && ledgerIds.has(id)).length
  const externalLiveCount = liveIds.filter(id => !ownedSet.has(id) && !ledgerIds.has(id)).length

  let activeTasksCount = 0
  let interruptedTasksCount = 0
  for (const task of deps.tasks()) {
    if (ACTIVE.includes(task.status)) activeTasksCount++
    if (task.status === 'interrupted') interruptedTasksCount++
  }

  let models: { ok: boolean; providers: number; models: number; failedProviders: { id: string; name: string; message: string }[]; error?: string }
  try {
    const cat = await deps.catalog()
    const modelCount = cat.groups.reduce((sum, g) => sum + g.models.length, 0)
    models = { ok: cat.groups.length > 0 && cat.failures.length === 0, providers: cat.groups.length, models: modelCount, failedProviders: cat.failures }
    if (cat.failures.length > 0) issues.push(`部分模型供应商目录加载失败（${cat.failures.length} 个）`)
    if (modelCount === 0) issues.push('当前可用模型目录为空')
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error)
    models = { ok: false, providers: 0, models: 0, failedProviders: [], error: msg }
    issues.push(`读取模型目录失败：${msg}`)
  }

  if (!deps.approvalAvailable) issues.push('Harness approval 服务不可用')
  if (!deps.permissionPresetsAvailable) issues.push('Harness permissionPresets 服务不可用')

  const pendingDeletes = await deps.pendingDeletes()
  if (pendingDeletes.state === 'unreadable') issues.push(pendingDeletes.error ?? '待删除记录无法读取')

  const hasError = !rootValid || !tokenPresent || !!deps.startupError || deps.readyState === 'failed'
  const status = hasError ? 'error' : issues.length > 0 ? 'warn' : 'ok'

  return {
    status,
    issues,
    ...(deps.runtime ? { runtime: deps.runtime } : {}),
    enabled: deps.enabled,
    readyState: deps.readyState,
    startupError: deps.startupError ?? null,
    storageError: deps.storageError ? String(deps.storageError) : null,
    storage: {
      dshHome: deps.dshHome,
      sessionsRoot: typeof deps.sessionsRoot === 'string' ? deps.sessionsRoot : null,
      rootValid,
      ...(rootError ? { rootError } : {}),
    },
    transport: {
      pipePath: deps.pipePath,
      endpointFile: deps.endpointFile,
      endpointReadable,
      ...(endpointReadable ? { endpoint } : {}),
      tokenFile: deps.tokenFile,
      tokenPresent,
      ...(tokenError ? { tokenError } : {}),
      httpEnabled: deps.httpEnabled,
      ...(deps.httpEndpoint ? { httpEndpoint: deps.httpEndpoint } : {}),
    },
    sessions: {
      ledgerCount,
      liveCount: liveIds.length,
      ownedLiveCount,
      unownedLedgerLiveCount,
      externalLiveCount,
      activeTasksCount,
      interruptedTasksCount,
    },
    models,
    services: {
      approvalAvailable: deps.approvalAvailable,
      permissionPresetsAvailable: deps.permissionPresetsAvailable,
      defaultPreset: deps.defaultPreset,
    },
    pendingDeletes,
  }
}
