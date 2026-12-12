/**
 * Persistent task records. Every MCP task (sync or async) gets one, so a caller
 * that lost its connection can find the task again, and a Harness restart
 * leaves an honest "interrupted" record instead of silently forgetting work.
 */
import { JsonWriter, readJson } from './persistence.ts'
import type { TurnEndReason } from '@deepseek-ai/dsh-session'
import type { RequestedSelection, Selection } from './selection.ts'

export type TaskStatus = 'queued' | 'running' | 'waiting_approval' | 'done' | 'failed' | 'cancelled' | 'interrupted'

export const ACTIVE: readonly TaskStatus[] = ['queued', 'running', 'waiting_approval']

export interface TaskProgress {
  /** Assistant messages produced so far. */
  steps: number
  toolCalls: number
  lastTool?: string
  /** Tail of the latest assistant text. */
  lastText?: string
  lastActivityAt: number
  /** Set while the agent waits for a human approval in Harness. */
  pendingApproval?: { toolName: string; reason?: string }
}

export interface TaskResultData {
  finalText: string
  toolCalls: { name: string; arguments: string }[]
  textTruncated?: boolean
  totalTextLength?: number
  toolCallsTruncated?: boolean
  totalToolCalls?: number
}

export interface StoredTask {
  id: string
  status: TaskStatus
  task: string
  createdAt: number
  startedAt?: number
  finishedAt?: number
  sessionId?: string
  workspace?: { id: string; title: string; path: string }
  cwd?: string
  provider: string
  model: string
  reasoningEffort?: string
  requestedSelection?: RequestedSelection
  effectiveSelection?: Selection | null
  configVersion?: string
  configSource?: string
  selectionEvidence?: 'llm/stream'
  requestCount?: number
  eventBaseline?: number
  transportRetries?: number
  termination?: { kind: string; error?: { code: string; message: string }; reason?: { kind: string }; droppedUnrun?: boolean; consumedEnd?: TurnEndReason }
  approval?: { mode: string; source: string; preset?: string; sandbox?: string; persistentGrants: false }
  approvalDiagnostics?: { tool: string; outcome?: string; reason: string }[]
  durability?: 'pending' | 'durable' | 'degraded'
  persistenceError?: string
  /** Message count before this task's prompt, for collecting its result after a reattach. */
  baseline?: number
  progress: TaskProgress
  result?: TaskResultData
  error?: string
}

const KEEP_MS = 7 * 24 * 60 * 60 * 1000
const KEEP_COUNT = 200

// Runtime receipts never belong in the persisted business snapshot.
const snapshotOf = (record: StoredTask) => ({ ...record, durability: 'durable' as const, persistenceError: undefined })

export class TaskStore {
  readonly records = new Map<string, StoredTask>()
  private timer: ReturnType<typeof setTimeout> | undefined
  private writer: JsonWriter
  private loading?: Promise<void>
  private revisions = new WeakMap<StoredTask, number>()

  private pending(record: StoredTask): number {
    const revision = (this.revisions.get(record) ?? 0) + 1
    this.revisions.set(record, revision)
    record.durability = 'pending'
    return revision
  }

  /**
   * `isProtected` marks records that must survive history truncation even when
   * they are not ACTIVE yet: a `cancelled` task whose runtime is still draining
   * is not settled, so dropping it would lose the outcome the caller is waiting for.
   */
  constructor(
    private readonly path: string,
    private readonly onError: (error: unknown) => void = () => {},
    private readonly isProtected: (record: StoredTask) => boolean = r => ACTIVE.includes(r.status),
  ) { this.writer = new JsonWriter(path) }

  get error() { return this.writer.error }

  async load(): Promise<void> {
    this.loading ??= (async () => {
      const list = await readJson<StoredTask[]>(this.path, () => [])
      if (!Array.isArray(list) || list.some(r => !r || typeof r.id !== 'string' || typeof r.status !== 'string')) throw new Error('STORAGE_READ_FAILED: invalid task records')
      // An on-disk record is the acknowledged snapshot, even if an old process
      // serialized a transient pending/degraded marker before its write settled.
      for (const record of list) this.records.set(record.id, { ...record, durability: 'durable', persistenceError: undefined })
    })()
    return this.loading
  }

  /** Coalesce writes; progress ticks call this often. */
  save(record?: StoredTask): void {
    for (const item of record ? [record] : this.records.values()) this.pending(item)
    if (this.timer) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      void this.flush().catch(this.onError)
    }, 2000)
  }

  flush(): Promise<void> {
    if (this.timer) {
      clearTimeout(this.timer)
      this.timer = undefined
    }
    const now = Date.now()
    const records = [...this.records.values()]
    // Protected records (active, or cancelled-but-still-settling) bypass both the
    // 7-day age limit and the 200-record history cap.
    const active = records.filter(r => this.isProtected(r))
    const history = records
      .filter(r => !this.isProtected(r) && now - (r.finishedAt ?? r.createdAt) < KEEP_MS)
      .sort((a, b) => b.createdAt - a.createdAt)
      .slice(0, KEEP_COUNT)
    const kept = [...active, ...history]
    this.records.clear()
    for (const record of kept) this.records.set(record.id, record)
    // Encode the successful target state without claiming it in live memory.
    // The snapshot is published only by JsonWriter's successful atomic rename.
    const receipts = kept.map(record => ({
      record, revision: this.pending(record), data: JSON.stringify(snapshotOf(record)),
    }))
    const acknowledge = (durability: 'durable' | 'degraded') => {
      for (const { record, revision, data } of receipts) {
        // A later write or progress mutation owns the live marker now. Even a
        // mutation without a flush must not inherit an older snapshot's receipt.
        if (this.records.get(record.id) !== record || this.revisions.get(record) !== revision) continue
        if (durability === 'durable' && JSON.stringify(snapshotOf(record)) !== data) { record.durability = 'pending'; continue }
        record.durability = durability
        if (durability === 'durable') delete record.persistenceError
        else record.persistenceError = 'STORAGE_WRITE_FAILED'
      }
    }
    return this.writer.write(receipts.map(({ data }) => JSON.parse(data))).then(
      () => acknowledge('durable'),
      error => { acknowledge('degraded'); throw error },
    )
  }
}
