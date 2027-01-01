/**
 * @drag0nm/bridge-dsh — client face.
 *
 * - Bottom-right floating toolbar (`shell.overlay`): MCP switch, single-model /
 *   provider mode, model + reasoning effort, default workspace, auto-approve,
 *   automatic archival and batch session management.
 * - "删除会话" row in every session's "…" menu (`sidebar.workspaces.session.menu.item`).
 *
 * Settings are this plugin's volatile config, read and written through
 * `remote.settings`. Host-only operations (legacy deletion refusal, batch, archive) go through
 * the `command` / `commandResult` mailbox fields, so no port is opened.
 */
import type { Context } from '@deepseek-ai/cordis'
import type {} from '@deepseek-ai/dsh-api-remotes/client'
import type {} from '@deepseek-ai/dsh-client-ui-layout/client'
import type {} from '@deepseek-ai/dsh-client-ui-renderer/client'
import type {} from '@deepseek-ai/dsh-client-ui-workspace/client'
import type { UseMenuOpenState } from '@deepseek-ai/dsh-client-ui-workspace/client'
import { IconTrashOutlineRegular, MenuItemButton } from '@deepseek-ai/dsh-client-ui-primitives'
import { useEffect, useRef, useState } from 'react'
import { STYLE } from './style.ts'
import { CleanupSection, type BatchAction, type BatchFilter } from './cleanup.tsx'
import { SettingsSync } from './settings-sync.ts'
import { TasksPanel, type CancelTaskResult, type InspectStatusResult, type ReleaseSessionResult } from './tasks-panel.tsx'
import { DoctorPanel } from './doctor-panel.tsx'
import { PERMISSION_PRESETS, type NewSessionPermission } from '../permissions.ts'

const NS = 'mcp-bridge'
const COMMAND_TIMEOUT_MS = 60_000

interface Effort { id: string; name: string }
interface Model { id: string; name: string; reasoning?: { efforts: Effort[]; defaultEffort?: string } }
interface Group { id: string; name: string; models: Model[] }
interface Catalog { default: { provider: string; model: string }; groups: Group[] }

interface Settings {
  enabled: boolean
  mode: 'single' | 'provider'
  singleProvider: string
  singleModel: string
  singleEffort: string
  providerId: string
  providerDefaultModel: string
  providerDefaultEffort: string
  providerAllowOverrides: boolean
  defaultWorkspace: string
  autoApprove: boolean
  approvalMode: 'inherit' | 'ask' | 'never'
  newSessionPermission?: NewSessionPermission
  autoCleanupDays: number
  command: string
  commandResult: string
  cleanupStatus: string
}

type Editable = Omit<Settings, 'command' | 'commandResult' | 'cleanupStatus'>

interface BridgeState {
  catalog: Catalog | null
  permissions: { defaultPreset: string; options: { value: string }[] } | null
  settings: Settings | null
  error: string | null
  saving: boolean
}

interface WorkspaceRow { workspaceId: string; title: string; path?: string; defaultEnvironmentId?: string }

interface Command {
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
type SendCommand = (command: Command) => Promise<any>

/** Minimal observable store compatible with the slot `hooks` compartment. */
function createStore<T>(initial: T) {
  let value = initial
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => value,
    subscribe(listener: () => void) {
      listeners.add(listener)
      return () => { listeners.delete(listener) }
    },
    update(patch: Partial<T>) {
      value = { ...value, ...patch }
      for (const listener of listeners) listener()
    },
  }
}

function unwrap<T>(result: unknown): T {
  if (result && typeof result === 'object' && 'ok' in result) {
    const envelope = result as { ok: boolean; value?: T; error?: { message?: string; code?: string } }
    if (envelope.ok) return envelope.value as T
    throw new Error(envelope.error?.message ?? String(envelope.error?.code ?? 'remote error'))
  }
  return result as T
}

function message(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

function parseJson<T>(raw: string | undefined): T | undefined {
  if (!raw) return undefined
  try { return JSON.parse(raw) as T } catch { return undefined }
}

export const name = 'mcp-bridge-toolbar'
export const inject = ['slots', 'remote', 'remote.models', 'remote.settings', 'remote.permissionPresets']

export function apply(ctx: Context): void {
  const { slots, remote } = ctx
  const store = createStore<BridgeState>({ catalog: null, permissions: null, settings: null, error: null, saving: false })
  const pending = new Map<string, { resolve: (value: unknown) => void; reject: (error: Error) => void; timer: ReturnType<typeof setTimeout>; poll: ReturnType<typeof setInterval> }>()

  const settleCommands = (settings: Settings) => {
    const reply = parseJson<{ id: string; ok: boolean; result?: unknown; error?: string }>(settings.commandResult)
    const waiter = reply && pending.get(reply.id)
    if (!reply || !waiter) return
    pending.delete(reply.id)
    clearTimeout(waiter.timer)
    clearInterval(waiter.poll)
    if (reply.ok) waiter.resolve(reply.result)
    else waiter.reject(new Error(reply.error ?? '执行失败'))
  }

  const loadCatalog = async () => {
    try {
      store.update({ catalog: unwrap<Catalog>(await remote.models.catalog()) })
    } catch (error) {
      store.update({ error: `模型列表加载失败：${message(error)}` })
    }
  }
  let permissionLoad = 0
  const loadPermissions = async () => {
    const ticket = ++permissionLoad
    try {
      const permissions = unwrap<NonNullable<BridgeState['permissions']>>(await remote.permissionPresets.catalog())
      if (ticket === permissionLoad) store.update({ permissions })
    } catch (error) {
      if (ticket === permissionLoad) store.update({ error: `权限预设读取失败：${message(error)}` })
    }
  }
  const sync = new SettingsSync<Settings>({
    async read() {
      const described = unwrap<{ namespaces: { ns: string; value: Settings }[] }>(await remote.settings.describe())
      const view = described.namespaces.find(n => n.ns === NS)
      if (!view) throw new Error('Harness 未加载 mcp-bridge 插件配置')
      settleCommands(view.value)
      return view.value
    },
    async write(patch) {
      const view = unwrap<{ value: Settings }>(await remote.settings.update(NS, patch, undefined))
      settleCommands(view.value)
      return view.value
    },
    publish(settings, saving, error) { store.update({ ...(settings ? { settings } : {}), saving, error }) },
  })
  const loadSettings = () => sync.load()
  const save = (patch: Partial<Editable>) => sync.save(patch)
  const performCommand: SendCommand = (command) => {
    const id = `cmd-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        pending.delete(id)
        clearInterval(poll)
        reject(new Error('Harness 没有响应（超过 60 秒）'))
      }, COMMAND_TIMEOUT_MS)
      // Don't rely on settings/document-updated alone: re-read until the host answers.
      const poll = setInterval(() => {
        if (!pending.has(id)) clearInterval(poll)
        else void loadSettings()
      }, 1_000)
      pending.set(id, { resolve, reject, timer, poll })
      const payload = JSON.stringify({ ...command, id, at: Date.now() })
      Promise.resolve(remote.settings.update(NS, { command: payload }, undefined)).then(unwrap).catch((error: unknown) => {
        pending.delete(id)
        clearTimeout(timer)
        clearInterval(poll)
        reject(new Error(`发送失败：${message(error)}`))
      })
    })
  }

  let commandQueue: Promise<unknown> = Promise.resolve()
  const sendCommand: SendCommand = command => {
    const result = commandQueue.then(() => performCommand(command))
    commandQueue = result.catch(() => undefined)
    return result
  }

  void loadCatalog()
  void loadPermissions()
  void loadSettings()
  for (const event of ['llm/adapters-updated', 'llm/models-updated', 'credentials/record-updated', 'credentials/reference-updated'] as const) {
    remote.$on(event, () => { void loadCatalog() })
  }
  remote.$on('settings/document-updated', () => { void loadSettings(); void loadCatalog(); void loadPermissions() })
  remote.$on('permission-presets/catalog-changed', () => { void loadPermissions() })
  ctx.on('connection/reset', () => { void loadCatalog(); void loadSettings(); void loadPermissions() })

  ctx.effect(() => {
    const tag = document.createElement('style')
    tag.dataset.plugin = 'bridge-dsh'
    tag.textContent = STYLE
    document.head.appendChild(tag)
    return () => {
      tag.remove()
      for (const waiter of pending.values()) {
        clearTimeout(waiter.timer)
        clearInterval(waiter.poll)
      }
      pending.clear()
    }
  }, 'mcp-bridge: toolbar style')

  slots.inject('shell.overlay', () => slots.register({
    name: 'shell.overlay',
    id: 'mcp-bridge.toolbar',
    order: 100,
    inject: () => ({ hooks: { bridge: store }, save, sendCommand, reload: () => { void loadCatalog(); void loadSettings(); void loadPermissions() } }),
  }, Toolbar))

  slots.inject('sidebar.workspaces.session.menu.item', () => slots.register({
    name: 'sidebar.workspaces.session.menu.item',
    id: 'mcp-bridge.delete-session',
    order: 420,
    inject: () => ({ sendCommand }),
  }, DeleteSessionMenuItem))
}

// ---- session "…" menu -----------------------------------------------------------

interface DeleteMenuProps {
  sessionId: string
  displayTitle: string
  useMenuOpenState: UseMenuOpenState
  sendCommand: SendCommand
}

function DeleteSessionMenuItem(_props: DeleteMenuProps) {
  return (
    <MenuItemButton disabled separatorBefore icon={<IconTrashOutlineRegular />} onSelect={() => {}}>
      永久删除暂不可用，请用归档
    </MenuItemButton>
  )
}

// ---- toolbar ---------------------------------------------------------------------

interface ToolbarProps {
  useBridge: <S>(selector: (state: BridgeState) => S) => S
  useWorkspaces?: <S>(selector: (state: { items: readonly WorkspaceRow[] }) => S) => S
  save: (patch: Partial<Editable>) => Promise<void>
  sendCommand: SendCommand
  reload: () => void
}

function modelLabel(catalog: Catalog | null, provider: string, model: string): string {
  const group = catalog?.groups.find(g => g.id === provider)
  return group?.models.find(m => m.id === model)?.name ?? (model || '未选择')
}

function permissionLabel(preset?: string): string {
  return ({ 'read-only': '仅可查看', 'workspace-write': '工作区访问', 'danger-full-access': '完全权限' } as Record<string, string>)[preset ?? ''] ?? preset ?? '读取中…'
}

function BridgeMark() {
  return (
    <svg className="dmb-mark" width="15" height="15" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="2" y="2" width="20" height="20" rx="5.5" stroke="currentColor" strokeOpacity="0.28" strokeWidth="1.6" />
      <circle cx="7.5" cy="12" r="2.3" fill="#4D6BFE" />
      <circle cx="16.5" cy="12" r="2.3" fill="#16A34A" />
      <line x1="9.8" y1="12" x2="14.2" y2="12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
    </svg>
  )
}

function Toolbar({ useBridge, useWorkspaces, save, sendCommand, reload }: ToolbarProps) {
  const catalog = useBridge(s => s.catalog)
  const permissions = useBridge(s => s.permissions)
  const settings = useBridge(s => s.settings)
  const error = useBridge(s => s.error)
  const saving = useBridge(s => s.saving)
  const workspaces = useWorkspaces?.(s => s.items) ?? []
  const [open, setOpen] = useState(false)
  const [showDetails, setShowDetails] = useState(false)
  const [tab, setTab] = useState<'settings' | 'tasks' | 'doctor'>('settings')
  const [inspect, setInspect] = useState<InspectStatusResult | null>(null)
  const [inspecting, setInspecting] = useState(false)
  const [inspectError, setInspectError] = useState<string | null>(null)
  const inspectInFlight = useRef(false)
  const inspectPending = useRef(false)
  const inspectedAt = useRef(0)
  const root = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return
    const onDown = (event: PointerEvent) => {
      if (root.current && !root.current.contains(event.target as Node)) setOpen(false)
    }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false) }
    document.addEventListener('pointerdown', onDown)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onDown)
      document.removeEventListener('keydown', onKey)
    }
  }, [open])

  // One `inspect-status` at a time: timer ticks that land on an in-flight request
  // are dropped, while explicit refresh / post-action refreshes queue one more.
  const inspectNow = async () => {
    if (inspectInFlight.current) {
      inspectPending.current = true
      return
    }
    if (document.visibilityState === 'hidden') return
    inspectInFlight.current = true
    setInspecting(true)
    try {
      const result: InspectStatusResult = await sendCommand({ action: 'inspect-status', taskLimit: 15, includeHistory: true })
      setInspect(result)
      inspectedAt.current = Date.now()
      setInspectError(null)
    } catch (cause) {
      setInspectError(message(cause))
    } finally {
      inspectInFlight.current = false
      setInspecting(false)
      if (inspectPending.current) {
        inspectPending.current = false
        void inspectNow()
      }
    }
  }

  const inspectLatest = useRef<() => void>(() => {})
  useEffect(() => { inspectLatest.current = () => { void inspectNow() } })

  const activeCount = inspect?.counts.active ?? 0
  const waitingApproval = inspect?.counts.waitingApproval ?? 0
  const doctorStatus = inspect?.doctor.status

  // Seed the pill counters once on mount; hidden documents skip network work.
  useEffect(() => {
    if (document.visibilityState !== 'hidden') inspectLatest.current()
  }, [])

  // Opening a data tab refreshes immediately unless a snapshot is under 1.5s old.
  useEffect(() => {
    if (!open || tab === 'settings') return
    if (Date.now() - inspectedAt.current < 1500) return
    inspectLatest.current()
  }, [open, tab])

  useEffect(() => {
    if (!open) return
    if (tab === 'settings' && activeCount === 0) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      inspectLatest.current()
    }, 4000)
    return () => { clearInterval(timer) }
  }, [open, tab, activeCount])

  // With the panel closed, keep a slow refresh only while tasks are active.
  useEffect(() => {
    if (open || activeCount === 0) return
    const timer = setInterval(() => {
      if (document.visibilityState === 'hidden') return
      inspectLatest.current()
    }, 15000)
    return () => { clearInterval(timer) }
  }, [open, activeCount])

  const refreshInspect = () => { void inspectNow() }
  const cancelTask = async (taskId: string) => {
    const result: CancelTaskResult = await sendCommand({ action: 'cancel-task', taskId })
    void inspectNow()
    return result
  }
  const releaseSession = async (sessionId: string) => {
    const result: ReleaseSessionResult = await sendCommand({ action: 'release-session', sessionId })
    void inspectNow()
    return result
  }
  const badge = waitingApproval > 0
    ? { text: `待审批 ${waitingApproval}`, tone: 'warn' as const }
    : activeCount > 0
      ? { text: `运行 ${activeCount}`, tone: 'run' as const }
      : doctorStatus === 'error'
        ? { text: '异常', tone: 'error' as const }
        : null

  const fallback = catalog?.default
  const enabled = settings?.enabled ?? false
  const mode = settings?.mode ?? 'single'
  const singleProvider = settings?.singleProvider || fallback?.provider || ''
  const singleModel = settings?.singleModel || fallback?.model || ''
  const providerId = settings?.providerId || fallback?.provider || ''
  const providerGroup = catalog?.groups.find(g => g.id === providerId)
  const providerDefault = settings?.providerDefaultModel || providerGroup?.models[0]?.id || ''
  const providerEntry = providerGroup?.models.find(m => m.id === providerDefault)
  const providerEfforts = providerEntry?.reasoning?.efforts ?? []
  const providerEffort = settings?.providerDefaultEffort || providerEntry?.reasoning?.defaultEffort || ''
  const singleEntry = catalog?.groups.find(g => g.id === singleProvider)?.models.find(m => m.id === singleModel)
  const efforts = singleEntry?.reasoning?.efforts ?? []
  const effortValue = settings?.singleEffort || singleEntry?.reasoning?.defaultEffort || ''

  const summary = mode === 'single'
    ? modelLabel(catalog, singleProvider, singleModel)
    : (providerGroup?.name ?? providerId) || '未选择供应商'
  const routeBadge = mode === 'single'
    ? '单模型锁定'
    : settings?.providerAllowOverrides ? '允许调用方选模' : '供应商锁定'
  const activePreset = settings?.newSessionPermission && settings.newSessionPermission !== 'default'
    ? settings.newSessionPermission
    : permissions?.defaultPreset
  const permBadge = activePreset ? `新会话: ${permissionLabel(activePreset)}` : '权限读取中'
  const isFullAccess = settings?.newSessionPermission === 'danger-full-access'

  return (
    <div className="dmb-root" ref={root}>
      {open && (
        <div className="dmb-panel" role="dialog" aria-label="DeepSeek Harness MCP">
          <div className="dmb-row dmb-head">
            <div className="dmb-brand">
              <BridgeMark />
              <span className="dmb-title">MCP 桥接</span>
              <span className={enabled ? 'dmb-state-pill dmb-state-pill-on' : 'dmb-state-pill'}>
                <span className="dmb-state-dot" aria-hidden="true" />
                <span>{enabled ? '就绪' : '已关闭'}</span>
              </span>
            </div>
            <label className="dmb-switch" title="开启后外部 MCP 客户端可调用 Harness">
              <input type="checkbox" role="switch" checked={enabled} disabled={!settings} onChange={e => void save({ enabled: e.target.checked })} />
              <span>{enabled ? '已开启' : '已关闭'}</span>
            </label>
          </div>

          <div className="dmb-tabs dmb-tabs-3" role="tablist" aria-label="MCP 桥接视图">
            <button type="button" role="tab" aria-selected={tab === 'settings'}
              className={tab === 'settings' ? 'dmb-tab dmb-tab-on' : 'dmb-tab'} onClick={() => setTab('settings')}>设置</button>
            <button type="button" role="tab" aria-selected={tab === 'tasks'}
              className={tab === 'tasks' ? 'dmb-tab dmb-tab-on' : 'dmb-tab'} onClick={() => setTab('tasks')}>
              任务
              {activeCount > 0 && (
                <span className={waitingApproval > 0 ? 'dmb-tab-badge dmb-tab-badge-warn' : 'dmb-tab-badge'}
                  title={waitingApproval > 0 ? `待审批 ${waitingApproval}` : `活跃 ${activeCount}`}>{activeCount}</span>
              )}
            </button>
            <button type="button" role="tab" aria-selected={tab === 'doctor'}
              className={tab === 'doctor' ? 'dmb-tab dmb-tab-on' : 'dmb-tab'} onClick={() => setTab('doctor')}>
              诊断
              {doctorStatus !== undefined && doctorStatus !== 'ok' && (
                <span className={doctorStatus === 'error' ? 'dmb-tab-dot dmb-tab-dot-error' : 'dmb-tab-dot dmb-tab-dot-warn'}
                  title={doctorStatus === 'error' ? '自检异常' : '自检需关注'} />
              )}
            </button>
          </div>

          {tab === 'settings' && (
            <>

          <div className="dmb-strip">
            <span className="dmb-chip">{routeBadge}</span>
            <span className={isFullAccess ? 'dmb-chip dmb-chip-warn' : 'dmb-chip'}>{permBadge}</span>
            <button type="button" className="dmb-info-btn" aria-expanded={showDetails} onClick={() => setShowDetails(v => !v)}>
              {showDetails ? '收起说明' : '边界说明'}
            </button>
          </div>

          <div className="dmb-tabs" role="tablist">
            {(['single', 'provider'] as const).map(value => (
              <button key={value} type="button" role="tab" aria-selected={mode === value}
                className={mode === value ? 'dmb-tab dmb-tab-on' : 'dmb-tab'}
                disabled={!settings} onClick={() => void save({ mode: value })}>
                {value === 'single' ? '单模型' : '供应商'}
              </button>
            ))}
          </div>

          {mode === 'single' ? (
            <>
              <label className="dmb-field">
                <div className="dmb-field-head">
                  <span>模型</span>
                  <span className="dmb-field-hint">已锁定</span>
                </div>
                <select value={`${singleProvider}\u0000${singleModel}`} disabled={!catalog || !settings}
                  onChange={e => {
                    const [provider, model] = e.target.value.split('\u0000')
                    void save({ singleProvider: provider, singleModel: model, singleEffort: '' })
                  }}>
                  {!singleEntry && <option value={`${singleProvider}\u0000${singleModel}`}>{singleModel || '请选择'}</option>}
                  {catalog?.groups.map(group => (
                    <optgroup key={group.id} label={group.name}>
                      {group.models.map(model => (
                        <option key={model.id} value={`${group.id}\u0000${model.id}`}>{model.name}</option>
                      ))}
                    </optgroup>
                  ))}
                </select>
              </label>
              {efforts.length > 0 && (
                <label className="dmb-field">
                  <div className="dmb-field-head">
                    <span>推理等级</span>
                    <span className="dmb-field-hint">已锁定</span>
                  </div>
                  <select value={effortValue} disabled={!settings} onChange={e => void save({ singleEffort: e.target.value })}>
                    {efforts.map(effort => <option key={effort.id} value={effort.id}>{effort.name}</option>)}
                  </select>
                </label>
              )}
            </>
          ) : (
            <>
              <label className="dmb-field">
                <div className="dmb-field-head">
                  <span>供应商</span>
                  <span className="dmb-field-hint">始终锁定</span>
                </div>
                <select value={providerId} disabled={!catalog || !settings}
                  onChange={e => void save({ providerId: e.target.value, providerDefaultModel: '', providerDefaultEffort: '' })}>
                  {!providerGroup && <option value={providerId}>{providerId || '请选择'}</option>}
                  {catalog?.groups.map(group => <option key={group.id} value={group.id}>{group.name}</option>)}
                </select>
              </label>
              <label className="dmb-field">
                <div className="dmb-field-head">
                  <span>默认模型</span>
                  <span className="dmb-field-hint">{settings?.providerAllowOverrides ? '可覆盖' : '已锁定'}</span>
                </div>
                <select value={providerDefault} disabled={!providerGroup || !settings}
                  onChange={e => void save({ providerDefaultModel: e.target.value, providerDefaultEffort: '' })}>
                  {providerGroup?.models.map(model => <option key={model.id} value={model.id}>{model.name}</option>)}
                </select>
              </label>
              {providerEfforts.length > 0 && (
                <label className="dmb-field">
                  <div className="dmb-field-head">
                    <span>默认推理等级</span>
                    <span className="dmb-field-hint">{settings?.providerAllowOverrides ? '可覆盖' : '已锁定'}</span>
                  </div>
                  <select value={providerEffort} disabled={!settings} onChange={e => void save({ providerDefaultEffort: e.target.value })}>
                    {providerEfforts.map(effort => <option key={effort.id} value={effort.id}>{effort.name}</option>)}
                  </select>
                </label>
              )}
              <label className="dmb-check">
                <input type="checkbox" role="switch" checked={settings?.providerAllowOverrides ?? false} disabled={!settings}
                  onChange={e => void save({ providerAllowOverrides: e.target.checked })} />
                <span>允许调用方选择模型/推理等级</span>
              </label>
            </>
          )}

          <label className="dmb-field">
            <div className="dmb-field-head">
              <span>默认工作区</span>
              <span className="dmb-field-hint">可由参数指定</span>
            </div>
            <select value={settings?.defaultWorkspace ?? ''} disabled={!settings}
              onChange={e => void save({ defaultWorkspace: e.target.value })}>
              <option value="">（未设置，需调用方指定）</option>
              {workspaces.map(w => <option key={w.workspaceId} value={w.workspaceId} title={w.path || undefined}>{w.title}</option>)}
            </select>
          </label>

          <label className="dmb-field">
            <div className="dmb-field-head">
              <span>新建 MCP 会话权限</span>
              <span className="dmb-field-hint">仅新会话</span>
            </div>
            <select value={settings?.newSessionPermission ?? 'default'} disabled={!settings || !permissions}
              onChange={e => void save({ newSessionPermission: e.target.value as NewSessionPermission, approvalMode: 'inherit' })}>
              <option value="default">Harness 新会话默认（{permissionLabel(permissions?.defaultPreset)}）</option>
              {PERMISSION_PRESETS.map(preset => <option key={preset} value={preset}
                disabled={!permissions?.options.some(option => option.value === preset)}>{permissionLabel(preset)}</option>)}
            </select>
          </label>

          {showDetails && (
            <div className="dmb-callout">
              与对话框使用同一权限预设，同时控制沙箱与审批；仅影响新建 MCP 会话，续聊和恢复保留已有权限。单次允许不会被记为持续授权。
              {mode === 'provider' && !settings?.providerAllowOverrides ? ' 供应商模式下默认模型与等级当前作为锁定约束生效。' : ''}
            </div>
          )}
          {isFullAccess && (
            <div className="dmb-callout dmb-callout-warn">
              完全权限按 Harness 同名预设执行，允许的文件与命令操作可超出当前工作区。
            </div>
          )}
          {settings?.approvalMode !== 'inherit' && settings?.approvalMode && (
            <div className="dmb-callout dmb-callout-warn">
              旧版独立审批策略仍保留；重选新会话权限后将改用完整权限预设，现有会话不会被改写。
            </div>
          )}
          {settings?.autoApprove && (
            <div className="dmb-callout dmb-callout-warn">
              旧“自动批准”配置已停用（原实现实际为拒绝）；请使用上方新会话权限预设。
            </div>
          )}

          <CleanupSection autoCleanupDays={settings?.autoCleanupDays} cleanupStatus={settings?.cleanupStatus} defaultWorkspace={settings?.defaultWorkspace}
            workspaces={workspaces} saveDays={settings ? days => void save({ autoCleanupDays: days }) : undefined} sendCommand={sendCommand} />

          {error && (
            <div className="dmb-error">
              {error}
              <button type="button" className="dmb-link" onClick={reload}>重试</button>
            </div>
          )}
            </>
          )}

          {tab === 'tasks' && (
            <TasksPanel status={inspect} loading={inspecting} error={inspectError}
              onRefresh={refreshInspect} onCancel={cancelTask} onRelease={releaseSession} />
          )}
          {tab === 'doctor' && (
            <DoctorPanel doctor={inspect?.doctor ?? null} loading={inspecting} error={inspectError} onRefresh={refreshInspect} />
          )}
        </div>
      )}
      <button type="button" className={enabled ? 'dmb-pill dmb-pill-on' : 'dmb-pill'} aria-expanded={open}
        title={`MCP ${enabled ? '已开启' : '已关闭'} · ${mode === 'single' ? '单模型' : '供应商'}：${summary}`}
        onClick={() => setOpen(v => !v)}>
        <span className="dmb-dot" aria-hidden="true" />
        <span>MCP</span>
        <span className="dmb-sep" aria-hidden="true">·</span>
        <span className="dmb-summary">{mode === 'single' ? summary : `供应商 ${summary}`}</span>
        {badge && (
          <span className={`dmb-pill-badge dmb-pill-badge-${badge.tone}`}>
            {badge.tone === 'warn' && <span className="dmb-pill-badge-dot dmb-dot-pulse" aria-hidden="true" />}
            {badge.text}
          </span>
        )}
        {saving && <span className="dmb-spin" aria-label="保存中" />}
      </button>
    </div>
  )
}
