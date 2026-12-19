/**
 * Toolbar "诊断" view: redacted bridge self-check snapshot from `inspect-status`.
 * The host already strips tokens and absolute paths before the snapshot leaves
 * the server, so this view only renders the fields it receives.
 */

export type DoctorStatus = 'ok' | 'warn' | 'error'
export type DoctorReadyState = 'pending' | 'ready' | 'failed'
export type PendingDeleteState = 'empty' | 'retained' | 'unreadable'

export interface DoctorReport {
  status: DoctorStatus
  issues: string[]
  runtime?: {
    bridgeVersion: string
    nodeVersion: string
    dshVersion: string | null
  }
  enabled: boolean
  readyState: DoctorReadyState
  startupError: string | null
  storageError: string | null
  storage: {
    rootValid: boolean
    rootError?: string
    sessionsRootConfigured: boolean
  }
  transport: {
    pipeConfigured: boolean
    endpointReadable: boolean
    tokenPresent: boolean
    tokenError?: string
    httpEnabled: boolean
    httpEndpoint?: string
  }
  sessions: {
    ledgerCount: number
    liveCount: number
    ownedLiveCount: number
    unownedLedgerLiveCount: number
    externalLiveCount: number
    activeTasksCount: number
    interruptedTasksCount: number
  }
  models: {
    ok: boolean
    providers: number
    models: number
    failedProviders: { id: string; name: string }[]
    error?: string
  }
  services: {
    approvalAvailable: boolean
    permissionPresetsAvailable: boolean
    defaultPreset: string | null
  }
  pendingDeletes: {
    state: PendingDeleteState
    count: number | null
    processing: boolean
    error?: string
  }
}

export interface DoctorPanelProps {
  doctor: DoctorReport | null
  loading: boolean
  error: string | null
  onRefresh: () => void
}

const HEALTH_LABEL: Record<DoctorStatus, string> = {
  ok: '健康',
  warn: '需关注',
  error: '异常',
}

const READY_LABEL: Record<DoctorReadyState, string> = {
  pending: '初始化中',
  ready: '就绪',
  failed: '启动失败',
}

const PENDING_DELETE_LABEL: Record<PendingDeleteState, string> = {
  empty: '无待删除记录',
  retained: '已保留',
  unreadable: '记录不可读',
}

const PRESET_LABEL: Record<string, string> = {
  'read-only': '仅可查看',
  'workspace-write': '工作区访问',
  'danger-full-access': '完全权限',
}

function presetLabel(preset: string): string {
  return PRESET_LABEL[preset] ?? preset
}

function deleteDetail(state: DoctorReport['pendingDeletes']): string {
  if (state.state === 'unreadable') return state.processing ? '正在检查' : '需人工检查'
  if (state.processing) return '正在处理'
  return `共 ${state.count ?? 0} 条`
}

export function DoctorPanel({ doctor, loading, error, onRefresh }: DoctorPanelProps) {
  if (!doctor) {
    return (
      <div className="dmb-view">
        {loading
          ? <div className="dmb-empty">正在读取任务与自检状态…</div>
          : error
            ? <div className="dmb-error">自检读取失败：{error}<button type="button" className="dmb-link" onClick={onRefresh}>重试</button></div>
            : <div className="dmb-empty">正在读取任务与自检状态…</div>}
      </div>
    )
  }

  const danger = doctor.status === 'error'
  const sessions = doctor.sessions
  const services = doctor.services
  const transport = doctor.transport
  const storage = doctor.storage
  const models = doctor.models
  const pending = doctor.pendingDeletes

  return (
    <div className="dmb-view">
      <div className={`dmb-health dmb-health-${doctor.status}`}>
        <span className="dmb-health-dot" aria-hidden="true" />
        <div className="dmb-health-main">
          <span className="dmb-health-label">{HEALTH_LABEL[doctor.status]}</span>
          <span className="dmb-health-ready">运行状态：{READY_LABEL[doctor.readyState]}</span>
        </div>
        <button type="button" className="dmb-mini-btn" disabled={loading} onClick={onRefresh}>
          {loading ? '自检中…' : '重新自检'}
        </button>
      </div>

      {error && (
        <div className="dmb-error">
          刷新失败：{error}
          <button type="button" className="dmb-link" onClick={onRefresh}>重试</button>
        </div>
      )}

      {doctor.issues.map((issue, index) => (
        <div key={index} className={danger ? 'dmb-callout dmb-callout-danger dmb-issue' : 'dmb-callout dmb-callout-warn dmb-issue'}>
          {issue}
        </div>
      ))}

      <div className="dmb-kv-grid">
        <div className="dmb-kv">
          <span className="dmb-kv-key">桥接开关</span>
          <span className={doctor.enabled ? 'dmb-kv-value dmb-kv-value-ok' : 'dmb-kv-value dmb-kv-value-warn'}>
            {doctor.enabled ? '已开启' : '已关闭'}
          </span>
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">本地管道与端点</span>
          <span className="dmb-kv-value">
            {transport.pipeConfigured ? '管道就绪' : '管道未配置'}
            {' · '}
            {transport.endpointReadable ? '端点可读' : '端点不可读'}
            <span className="dmb-kv-sub" title={transport.httpEndpoint}>
              {transport.httpEnabled ? 'HTTP 已启用' : 'HTTP 未启用'}
            </span>
          </span>
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">认证令牌</span>
          <span className={transport.tokenPresent ? 'dmb-kv-value dmb-kv-value-ok' : 'dmb-kv-value dmb-kv-value-error'}>
            {transport.tokenPresent ? '已配置' : '缺失'}
          </span>
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">存储根目录</span>
          <span className={storage.rootValid ? 'dmb-kv-value dmb-kv-value-ok' : 'dmb-kv-value dmb-kv-value-error'}>
            {storage.rootValid ? '校验通过' : '校验失败'}
          </span>
          <span className="dmb-kv-sub">会话根{storage.sessionsRootConfigured ? '已配置' : '未配置'}</span>
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">模型目录</span>
          <span className={models.ok ? 'dmb-kv-value' : 'dmb-kv-value dmb-kv-value-warn'}>
            {models.providers} 供应商 / {models.models} 模型
          </span>
          {models.failedProviders.length > 0 && (
            <span className="dmb-kv-sub">加载失败：{models.failedProviders.map(provider => provider.name).join('、')}</span>
          )}
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">服务依赖</span>
          <span className={services.approvalAvailable && services.permissionPresetsAvailable ? 'dmb-kv-value dmb-kv-value-ok' : 'dmb-kv-value dmb-kv-value-error'}>
            审批{services.approvalAvailable ? '可用' : '缺失'} · 预设{services.permissionPresetsAvailable ? '可用' : '缺失'}
          </span>
          {services.defaultPreset && <span className="dmb-kv-sub">默认 {presetLabel(services.defaultPreset)}</span>}
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">会话与任务</span>
          <span className="dmb-kv-value"
            title={`持有 ${sessions.ownedLiveCount} · 未持有账本 ${sessions.unownedLedgerLiveCount} · 外部 ${sessions.externalLiveCount}`}>
            账本 {sessions.ledgerCount} · 在线 {sessions.liveCount}
            <span className="dmb-kv-sub">任务 活跃 {sessions.activeTasksCount} · 中断 {sessions.interruptedTasksCount}</span>
          </span>
        </div>

        <div className="dmb-kv">
          <span className="dmb-kv-key">待删除记录</span>
          <span className={pending.state === 'unreadable' ? 'dmb-kv-value dmb-kv-value-error' : 'dmb-kv-value'}>
            {PENDING_DELETE_LABEL[pending.state]}
          </span>
          <span className="dmb-kv-sub">{deleteDetail(pending)}</span>
        </div>
      </div>

      <p className="dmb-footnote">
        {doctor.runtime
          ? `Bridge v${doctor.runtime.bridgeVersion} · DSH ${doctor.runtime.dshVersion ?? '未知'} · Node ${doctor.runtime.nodeVersion} · `
          : ''}
        仅展示脱敏运行态摘要；不输出令牌与敏感凭证。
      </p>
    </div>
  )
}
