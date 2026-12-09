/**
 * Toolbar "任务" view: MCP delegation tasks plus the sessions this plugin owns.
 * The view renders the host `inspect-status` snapshot; cancel and release
 * requests go back through the toolbar mailbox.
 */
import { useState } from 'react'
import type { DoctorReport } from './doctor-panel.tsx'

export type InspectTaskStatus = 'queued' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled' | 'interrupted'

export interface InspectPendingApproval {
  toolName: string
  reason?: string
}

export interface InspectTaskItem {
  taskId: string
  status: InspectTaskStatus
  settling: boolean
  cancellable: boolean
  taskPreview: string
  sessionId?: string
  workspaceTitle?: string
  provider: string
  model: string
  reasoningEffort?: string
  createdAt: number
  startedAt?: number
  finishedAt?: number
  idleSec?: number
  transportRetries: number
  durability?: string
  progress: {
    steps: number
    toolCalls: number
    lastTool?: string
    lastTextPreview?: string
    lastActivityAt: number
    pendingApproval?: InspectPendingApproval
  }
  summary?: string
  error?: string
}

export interface InspectOwnedSession {
  sessionId: string
  title: string
  workspaceTitle?: string
  liveStatus: string | null
  busy: boolean
  releasable: boolean
  updatedAt?: number
}

export interface InspectCounts {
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

export interface InspectStatusResult {
  fetchedAt: number
  counts: InspectCounts
  tasks: InspectTaskItem[]
  ownedSessions: InspectOwnedSession[]
  doctor: DoctorReport
}

export interface CancelTaskResult {
  taskId: string
  cancelled: boolean
  status: string
  settling: boolean
  reason?: string
}

export interface ReleaseSessionResult {
  sessionId: string
  released: boolean
  reason?: string
}

export interface TasksPanelProps {
  status: InspectStatusResult | null
  loading: boolean
  error: string | null
  onRefresh: () => void
  onCancel: (taskId: string) => Promise<CancelTaskResult>
  onRelease: (sessionId: string) => Promise<ReleaseSessionResult>
}

type BadgeTone = 'waiting' | 'running' | 'queued' | 'stopping' | 'done' | 'failed' | 'interrupted' | 'cancelled'

const STATUS_LABEL: Record<BadgeTone, string> = {
  waiting: '等待审批',
  running: '运行中',
  queued: '排队中',
  stopping: '停止中',
  done: '已完成',
  failed: '失败',
  interrupted: '已中断',
  cancelled: '已取消',
}

const ACTIVE_STATUS: readonly InspectTaskStatus[] = ['queued', 'running', 'waiting_approval']

const RELEASE_REASON: Record<string, string> = {
  'not-live': '会话已不在运行',
}

const TONE_OF: Record<InspectTaskStatus, BadgeTone> = {
  queued: 'queued',
  running: 'running',
  waiting_approval: 'waiting',
  done: 'done',
  failed: 'failed',
  cancelled: 'cancelled',
  interrupted: 'interrupted',
}

function isActive(task: InspectTaskItem): boolean {
  return ACTIVE_STATUS.includes(task.status)
}

function taskTone(task: InspectTaskItem): BadgeTone {
  if (task.status === 'cancelled' && task.settling) return 'stopping'
  return TONE_OF[task.status]
}

function timeBase(task: InspectTaskItem): number {
  if (isActive(task)) return task.progress.lastActivityAt
  return task.finishedAt ?? task.startedAt ?? task.createdAt
}

function relativeTime(at: number, now: number): string {
  const seconds = Math.max(0, Math.round((now - at) / 1000))
  if (seconds < 5) return '刚刚'
  if (seconds < 60) return `${seconds} 秒前`
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  return `${Math.floor(hours / 24)} 天前`
}

function clockTime(at: number): string {
  const date = new Date(at)
  const pad = (value: number) => String(value).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`
}

function errorText(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

interface TaskCardProps {
  task: InspectTaskItem
  now: number
  confirming: boolean
  busy: boolean
  onAskCancel: () => void
  onConfirmCancel: () => void
  onKeep: () => void
}

function TaskCard({ task, now, confirming, busy, onAskCancel, onConfirmCancel, onKeep }: TaskCardProps) {
  const tone = taskTone(task)
  const active = isActive(task)
  const approval = task.progress.pendingApproval
  return (
    <div className="dmb-card">
      <div className="dmb-card-head">
        <span className={`dmb-task-dot dmb-task-dot-${tone}`} aria-hidden="true" />
        <span className={`dmb-badge dmb-badge-${tone}`}>{STATUS_LABEL[tone]}</span>
        {task.transportRetries > 0 && <span className="dmb-badge dmb-badge-retry">瞬断重试 {task.transportRetries}次</span>}
        <span className="dmb-card-time" title={new Date(timeBase(task)).toLocaleString()}>{relativeTime(timeBase(task), now)}</span>
      </div>
      <div className="dmb-card-task" title={task.taskPreview}>{task.taskPreview}</div>
      <div className="dmb-card-meta">{[task.workspaceTitle, task.model].filter(Boolean).join(' · ')}</div>
      {approval && (
        <div className="dmb-callout dmb-callout-warn dmb-card-approval">
          <div>等待批准：{approval.toolName}</div>
          {approval.reason && <div className="dmb-card-approval-reason">{approval.reason}</div>}
        </div>
      )}
      {active && task.summary && <div className="dmb-card-summary">{task.summary}</div>}
      {active && (task.idleSec ?? 0) >= 30 && <div className="dmb-card-idle">已空闲 {task.idleSec} 秒，暂无新进展</div>}
      {task.error && (task.status === 'failed' || task.status === 'interrupted') && (
        <div className="dmb-card-error">{task.error}</div>
      )}
      {task.cancellable && (
        confirming ? (
          <div className="dmb-card-confirm">
            <span>确认停止该任务？</span>
            <button type="button" className="dmb-btn dmb-btn-danger" disabled={busy} onClick={onConfirmCancel}>
              {busy ? '停止中…' : '确认取消'}
            </button>
            <button type="button" className="dmb-btn" disabled={busy} onClick={onKeep}>保留</button>
          </div>
        ) : (
          <div className="dmb-card-actions">
            <button type="button" className="dmb-task-action" onClick={onAskCancel}>取消任务</button>
          </div>
        )
      )}
    </div>
  )
}

export function TasksPanel({ status, loading, error, onRefresh, onCancel, onRelease }: TasksPanelProps) {
  const [confirming, setConfirming] = useState<string | null>(null)
  const [busy, setBusy] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [actionError, setActionError] = useState<string | null>(null)

  const counts = status?.counts
  const tasks = status?.tasks ?? []
  const sessions = status?.ownedSessions ?? []
  const waiting = counts?.waitingApproval ?? 0
  const now = status?.fetchedAt ?? Date.now()

  const cancel = async (task: InspectTaskItem) => {
    setBusy(task.taskId)
    setActionError(null)
    setNotice(null)
    try {
      const result = await onCancel(task.taskId)
      setConfirming(null)
      setNotice(result.cancelled ? '已发出停止请求。' : '任务已结束，无需停止。')
    } catch (cause) {
      setActionError(`停止任务失败：${errorText(cause)}`)
    } finally {
      setBusy(null)
    }
  }

  const release = async (session: InspectOwnedSession) => {
    setBusy(session.sessionId)
    setActionError(null)
    setNotice(null)
    try {
      const result = await onRelease(session.sessionId)
      const reason = result.reason ? RELEASE_REASON[result.reason] ?? result.reason : '状态已变化'
      setNotice(result.released ? `已释放会话「${session.title}」。` : `未释放会话：${reason}。`)
    } catch (cause) {
      setActionError(`释放会话失败：${errorText(cause)}`)
    } finally {
      setBusy(null)
    }
  }

  if (!status) {
    return (
      <div className="dmb-view">
        {loading
          ? <div className="dmb-empty">正在读取任务与自检状态…</div>
          : error
            ? <div className="dmb-error">读取失败：{error}<button type="button" className="dmb-link" onClick={onRefresh}>重试</button></div>
            : <div className="dmb-empty">正在读取任务与自检状态…</div>}
      </div>
    )
  }

  return (
    <div className="dmb-view">
      <div className="dmb-task-tools">
        <div className="dmb-task-chips">
          <span className="dmb-chip">活跃 {counts?.active ?? 0}</span>
          <span className={waiting > 0 ? 'dmb-chip dmb-chip-warn' : 'dmb-chip'}>待审批 {waiting}</span>
          <span className="dmb-chip">中断 {counts?.interrupted ?? 0}</span>
          <span className="dmb-chip">可释放 {counts?.ownedIdle ?? 0}</span>
        </div>
        <div className="dmb-task-side">
          <span className="dmb-task-stamp" title="上次成功刷新时间">{clockTime(status.fetchedAt)}</span>
          <button type="button" className="dmb-mini-btn" disabled={loading} onClick={onRefresh}>
            {loading ? '刷新中…' : '刷新'}
          </button>
        </div>
      </div>

      {error && (
        <div className="dmb-error">
          刷新失败：{error}
          <button type="button" className="dmb-link" onClick={onRefresh}>重试</button>
        </div>
      )}
      {notice && <div className="dmb-notice">{notice}</div>}
      {actionError && <div className="dmb-error">{actionError}</div>}

      {tasks.length === 0
        ? <div className="dmb-empty">暂无 MCP 委派任务</div>
        : tasks.map(task => (
          <TaskCard
            key={task.taskId}
            task={task}
            now={now}
            confirming={confirming === task.taskId}
            busy={busy === task.taskId}
            onAskCancel={() => {
              setConfirming(task.taskId)
              setNotice(null)
              setActionError(null)
            }}
            onConfirmCancel={() => { void cancel(task) }}
            onKeep={() => setConfirming(null)}
          />
        ))}

      {sessions.length > 0 && (
        <div className="dmb-sessions">
          <div className="dmb-sessions-head">
            插件持有会话
            <span className="dmb-sessions-count">{sessions.length}</span>
          </div>
          {sessions.map(session => (
            <div className="dmb-session-row" key={session.sessionId}>
              <div className="dmb-session-main">
                <span className="dmb-session-title" title={`${session.title}（${session.sessionId}）`}>{session.title}</span>
                <span className="dmb-session-meta">
                  {[session.busy ? '运行中' : '空闲', session.workspaceTitle].filter(Boolean).join(' · ')}
                </span>
              </div>
              {session.releasable
                ? (
                  <button type="button" className="dmb-mini-btn" disabled={busy === session.sessionId}
                    onClick={() => { void release(session) }}>
                    {busy === session.sessionId ? '释放中…' : '释放'}
                  </button>
                )
                : <button type="button" className="dmb-mini-btn" disabled title="会话正在运行">使用中</button>}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
