import assert from 'node:assert/strict'
import { mkdir, readFile, rm, symlink, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { test } from 'node:test'
import { fixture, gate, sleep } from './harness.mjs'

let sequence = 0

async function until(read, accepts, label) {
  const deadline = Date.now() + 5000
  do {
    const value = await read()
    if (accepts(value)) return value
    await sleep(10)
  } while (Date.now() < deadline)
  assert.fail('Timed out waiting for ' + label)
}

async function mailbox(f, command) {
  const id = 'toolbar-inspect-' + ++sequence
  await f.ctx.settings.update('mcp-bridge', { command: JSON.stringify({ id, at: Date.now(), ...command }) })
  return until(() => JSON.parse(f.values.commandResult || '{}'), reply => reply.id === id, command.action)
}

async function command(f, action, args = {}) {
  const reply = await mailbox(f, { action, ...args })
  assert.equal(reply.ok, true, reply.error)
  return reply.result
}

async function refused(f, action, args, error) {
  const reply = await mailbox(f, { action, ...args })
  assert.equal(reply.ok, false)
  if (typeof error === 'string') assert.equal(reply.error, error)
  else assert.match(reply.error, error)
}

async function withFixture(run, seed) {
  const f = await fixture(seed)
  try {
    await run(f)
  } finally {
    await f.close()
    await rm(f.home, { recursive: true, force: true })
  }
}

async function tool(f, name, args) {
  const reply = await f.call(name, args)
  assert.equal(reply.error, false, JSON.stringify(reply.body))
  return reply.body
}

function longText(word, count) {
  return ' \t' + word + ' \r\n\t' + 'x'.repeat(count) + '  '
}

test('inspect-status bounds and filters stored tasks while disabled', async () => {
  const approval = gate()
  const startedAt = Date.now() - 2000
  const task = (id, offset, status = 'done') => ({
    id, status, task: 'history', createdAt: startedAt + offset, provider: 'p', model: 'a',
    progress: { steps: 0, toolCalls: 0, lastActivityAt: startedAt },
  })
  await withFixture(async f => {
    try {
      const tasksFile = join(f.home, 'mcp-bridge', 'tasks.json')
      const before = Date.now()
      const all = await command(f, 'inspect-status')
      assert.ok(all.fetchedAt >= before && all.fetchedAt <= Date.now())
      assert.equal(all.tasks.length, 15)
      assert.deepEqual(all.counts, {
        total: 36, active: 1, queued: 0, running: 0, waitingApproval: 1, retriedActive: 1,
        interrupted: 1, failed: 1, ownedIdle: 0, ownedTotal: 0,
      })
      assert.equal(all.doctor.enabled, false)
      assert.equal(all.doctor.readyState, 'ready')
      assert.deepEqual(all.tasks.slice(0, 4).map(row => row.taskId), [
        'recover-live', 'interrupted', 'failed', 'history-32',
      ])
      const [active, , failed] = all.tasks
      assert.equal(active.transportRetries, 1)
      assert.equal(active.cancellable, true)
      assert.equal(active.progress.pendingApproval.toolName, 'write')
      assert.equal(failed.taskPreview, 'prompt ' + 'x'.repeat(88) + '…')
      assert.equal(failed.progress.lastTextPreview, 'assistant ' + 'x'.repeat(109) + '…')
      assert.equal(failed.progress.pendingApproval.reason, 'reason ' + 'x'.repeat(112) + '…')
      assert.equal(failed.error, 'error ' + 'x'.repeat(153) + '…')
      assert.equal(failed.progress.toolCalls, 3)
      assert.equal(failed.progress.lastTool, 'fixture-tool')
      assert.equal(failed.transportRetries, 0)
      assert.equal(failed.cancellable, false)
      assert.equal(failed.settling, false)
      assert.equal(failed.durability, 'durable')
      assert.equal(Object.hasOwn(failed, 'result'), false)
      assert.equal(Object.hasOwn(failed.progress, 'lastText'), false)
      assert.equal(Object.hasOwn(all.tasks[3].progress, 'lastTextPreview'), false)
      assert.doesNotMatch(JSON.stringify(all), /fixture-final-text|fixture-tool-arguments/)
      assert.deepEqual((await command(f, 'inspect-status', { includeHistory: false })).tasks.map(t => t.taskId), ['recover-live'])
      for (const [taskLimit, expected] of [[100, 30], [0, 1], [-4, 1], [2.9, 2], ['5', 15], [null, 15]]) {
        assert.equal((await command(f, 'inspect-status', { taskLimit })).tasks.length, expected)
      }
      const persisted = JSON.parse(await readFile(tasksFile, 'utf8'))
      assert.equal(persisted.find(row => row.id === 'failed').result.finalText, 'fixture-final-text')
    } finally {
      approval.resolve('allowed-once')
    }
  }, async f => {
    f.values.enabled = false
    f.answer = () => approval.promise
    const sessionId = 'fixture-recovered'
    await f.sessionFile(sessionId, { mcp: true })
    const live = f.agent(sessionId, { provider: 'p', model: 'a', reasoningEffort: 'high' })
    f.live.set(sessionId, live)
    live.followup({ content: [{ type: 'text', text: 'approval' }] })
    await until(() => f.asked, count => count === 1, 'recovered approval')
    const records = Array.from({ length: 33 }, (_, index) => task('history-' + index, index))
    records.push({
      ...task('failed', 100, 'failed'),
      task: longText('prompt', 140),
      progress: {
        steps: 2, toolCalls: 3, lastTool: 'fixture-tool', lastActivityAt: startedAt,
        lastText: longText('assistant', 180),
        pendingApproval: { toolName: 'fixture-tool', reason: longText('reason', 130) },
      },
      error: longText('error', 220),
      result: { finalText: 'fixture-final-text', toolCalls: [{ name: 'fixture-tool', arguments: 'fixture-tool-arguments' }] },
    }, task('interrupted', 101, 'queued'), {
      ...task('recover-live', 102, 'running'), sessionId, baseline: 0, eventBaseline: 0, transportRetries: 1,
    })
    await writeFile(join(f.home, 'mcp-bridge', 'tasks.json'), JSON.stringify(records))
  })
})

test('mailbox observes active ordering and settling, cancels tasks, and releases only eligible sessions', async () => {
  const approval = gate()
  const drain = gate()
  const runGate = gate()
  await withFixture(async f => {
    try {
      const idle = await tool(f, 'run_task', { task: 'finished', title: 'Idle fixture' })
      const create = f.ctx.agents.create
      f.ctx.agents.create = async options => {
        const handle = await create(options)
        const whenIdle = handle.agent.whenIdle
        handle.agent.whenIdle = async () => { await whenIdle(); await drain.promise }
        return handle
      }
      const waiting = await tool(f, 'start_task', { task: 'approval', title: 'Approval fixture' })
      await until(() => tool(f, 'get_task', { taskId: waiting.taskId }), row => row.status === 'waiting_approval', 'approval state')
      f.ctx.agents.create = create
      const running = await tool(f, 'start_task', { task: 'hold stream' })
      await until(() => f.live.get(running.sessionId)?.status, status => status === 'running', 'running session')
      const queued = await tool(f, 'start_task', { task: 'queued work' })
      const snapshot = await command(f, 'inspect-status')
      assert.deepEqual(snapshot.tasks.map(row => [row.taskId, row.status]), [
        [waiting.taskId, 'waiting_approval'], [running.taskId, 'running'],
        [queued.taskId, 'queued'], [idle.taskId, 'done'],
      ])
      assert.deepEqual(snapshot.tasks.map(row => row.cancellable), [true, true, true, false])
      assert.deepEqual(snapshot.counts, {
        total: 4, active: 3, queued: 1, running: 1, waitingApproval: 1, retriedActive: 0,
        interrupted: 0, failed: 0, ownedIdle: 1, ownedTotal: 3,
      })
      assert.deepEqual(snapshot.ownedSessions.map(row => [row.sessionId, row.liveStatus, row.busy, row.releasable]), [
        [running.sessionId, 'running', true, false], [waiting.sessionId, 'running', true, false],
        [idle.sessionId, 'idle', false, true],
      ])
      assert.equal(snapshot.ownedSessions[2].workspaceTitle, 'Fixture')
      assert.equal(snapshot.ownedSessions[2].title, '[MCP] Idle fixture')
      assert.equal(typeof snapshot.ownedSessions[2].updatedAt, 'number')
      assert.ok(snapshot.tasks[0].summary)
      assert.ok(snapshot.tasks[0].idleSec >= 0)

      const cacheTarget = join(f.home, 'outside-cache')
      const cacheParent = join(f.home, 'storages', 'session_projcache')
      await mkdir(cacheTarget)
      await mkdir(cacheParent, { recursive: true })
      await symlink(cacheTarget, join(cacheParent, 'sessions'), process.platform === 'win32' ? 'junction' : 'dir')
      await mkdir(join(f.home, 'sessions', 'duplicate-bucket', idle.sessionId), { recursive: true })
      const fallback = (await command(f, 'inspect-status')).ownedSessions.find(row => row.sessionId === idle.sessionId)
      assert.equal(fallback.title, idle.sessionId)
      assert.equal(Object.hasOwn(fallback, 'updatedAt'), false)

      f.values.enabled = false
      for (const taskId of [undefined, '   ', 123]) await refused(f, 'cancel-task', { taskId }, '缺少 taskId')
      await refused(f, 'cancel-task', { taskId: 'fixture-unknown' }, /^TASK_NOT_FOUND:/)
      for (const sessionId of [undefined, '\t', 123]) await refused(f, 'release-session', { sessionId }, '缺少 sessionId')
      await refused(f, 'release-session', { sessionId: '../fixture' }, /^INVALID_SESSION_ID:/)
      const unowned = f.agent('external-fixture', { provider: 'p', model: 'a' })
      f.live.set(unowned.id, unowned)
      await refused(f, 'release-session', { sessionId: unowned.id }, /^UNOWNED_LIVE_SESSION:/)
      assert.equal(f.live.get(unowned.id), unowned)
      f.live.get(idle.sessionId).status = 'running'
      await refused(f, 'release-session', { sessionId: idle.sessionId }, /^SESSION_BUSY:/)
      f.live.get(idle.sessionId).status = 'idle'

      assert.deepEqual(await command(f, 'cancel-task', { taskId: waiting.taskId }), {
        taskId: waiting.taskId, cancelled: true, status: 'cancelled', settling: true,
      })
      const persisted = JSON.parse(await readFile(join(f.home, 'mcp-bridge', 'tasks.json'), 'utf8'))
      assert.equal(persisted.find(row => row.id === waiting.taskId).status, 'cancelled')
      assert.deepEqual(await command(f, 'cancel-task', { taskId: waiting.taskId }), {
        taskId: waiting.taskId, cancelled: false, status: 'cancelled', settling: true, reason: 'already-terminal',
      })
      const settling = (await command(f, 'inspect-status')).tasks.find(row => row.taskId === waiting.taskId)
      assert.equal(settling.settling, true)
      assert.equal(settling.cancellable, false)
      assert.deepEqual((await command(f, 'inspect-status', { includeHistory: false })).tasks.map(row => row.taskId), [
        running.taskId, queued.taskId,
      ])
      assert.equal((await command(f, 'cancel-task', { taskId: queued.taskId })).status, 'cancelled')
      drain.resolve()
      await until(() => command(f, 'inspect-status'), state => state.tasks.some(row => row.taskId === waiting.taskId && !row.settling), 'cancelled runtime to drain')
      assert.deepEqual(await command(f, 'cancel-task', { taskId: waiting.taskId }), {
        taskId: waiting.taskId, cancelled: false, status: 'cancelled', settling: false, reason: 'already-terminal',
      })
      assert.deepEqual(await command(f, 'release-session', { sessionId: ' ' + idle.sessionId + ' ' }), {
        sessionId: idle.sessionId, released: true,
      })
      assert.deepEqual(await command(f, 'release-session', { sessionId: idle.sessionId }), {
        sessionId: idle.sessionId, released: false, reason: 'not-live',
      })
      assert.equal((await command(f, 'inspect-status')).ownedSessions.some(row => row.sessionId === idle.sessionId), false)
      assert.equal(f.archived.length, 0)
      assert.ok(f.workspace.sessionIds.includes(idle.sessionId))
    } finally {
      approval.resolve('allowed-once')
      drain.resolve()
      runGate.resolve()
    }
  }, f => {
    f.answer = () => approval.promise
    f.ctx.on('llm/stream', (request, next) => {
      if (request.messages[0].content[0].text !== 'hold stream') return next()
      return (async function* () { await runGate.promise; yield* next() })()
    })
  })
})

test('mailbox doctor sanitizes transport metadata and diagnostic errors', async () => {
  const secret = 'offline-fixture-only'
  await withFixture(async f => {
    const reported = await tool(f, 'bridge_doctor')
    assert.equal(reported.transport.tokenFile, f.config.authTokenFile)
    assert.equal(reported.transport.endpoint.pid, process.pid)
    const clean = (await command(f, 'inspect-status')).doctor
    assert.deepEqual(clean.storage, { rootValid: true, sessionsRootConfigured: true })
    assert.deepEqual(clean.transport, {
      pipeConfigured: true, endpointReadable: true, tokenPresent: true, httpEnabled: false,
    })
    assert.ok(clean.models.ok)

    const { endpointFile, tokenFile } = reported.transport
    await rm(endpointFile)
    await rm(tokenFile)
    await writeFile(join(f.home, 'mcp-bridge', 'pending-deletes.json'), '{broken')
    f.ctx.sessionPersistence.root = join(f.home, 'custom sessions root')
    const paths = [f.home, endpointFile, tokenFile, f.ctx.sessionPersistence.root, f.config.pipePath]
    const windowsVariant = process.platform === 'win32' ? tokenFile.toUpperCase().replaceAll('\\', '/') : tokenFile
    const outsidePath = process.platform === 'win32' ? 'C:\\fixture unrelated\\models.json' : '/fixture unrelated/models.json'
    const diagnostic = [...paths, windowsVariant, secret, '"' + outsidePath + '"'].join(' | ')
    const originals = f.ctx.llm.listProviders
    f.ctx.llm.listProviders = () => { throw new Error(diagnostic) }
    const failed = (await command(f, 'inspect-status')).doctor
    assert.equal(failed.status, 'error')
    assert.equal(failed.readyState, 'ready')
    assert.match(failed.storage.rootError, /UNSUPPORTED_SESSION_STORAGE/)
    assert.equal(failed.transport.endpointReadable, false)
    assert.equal(failed.transport.tokenPresent, false)
    assert.match(failed.transport.tokenError, /<token-file>/)
    assert.ok(failed.issues.some(issue => issue.includes('<endpoint.json>')))
    assert.match(failed.models.error, /<dsh-home> \| <endpoint.json> \| <token-file> \| <sessions-root> \| <pipe>/)
    assert.equal(failed.pendingDeletes.state, 'unreadable')
    f.ctx.llm.listProviders = originals
    f.ctx.llm.listModels = async () => { throw new Error(diagnostic) }
    const partial = (await command(f, 'inspect-status')).doctor
    assert.equal(partial.models.failedProviders.length, 2)
    assert.match(partial.models.failedProviders[0].message, /<token> \| "<path>"/)
    for (const doctor of [clean, failed, partial]) {
      const json = JSON.stringify(doctor)
      assert.doesNotMatch(json, /"(?:dshHome|sessionsRoot|tokenFile|endpointFile|pid|pipePath|endpoint)":/)
      for (const value of [...paths, windowsVariant, secret, outsidePath]) {
        assert.ok(!json.includes(JSON.stringify(value).slice(1, -1)), 'diagnostic revealed a fixture secret or path')
      }
    }
  }, async f => {
    await mkdir(f.ctx.sessionPersistence.root)
    f.config.authTokenFile = join(f.home, 'custom (fixture) token.txt')
    await writeFile(f.config.authTokenFile, secret + '\n')
  })
})
