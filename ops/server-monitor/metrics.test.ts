import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateAlerts, importSar, mean, type Incident, type Metric } from './metrics.ts'
import { assess, checkBackup, type Snapshot } from './health.ts'

const at = Date.UTC(2026, 11, 31, 8)
const snapshot: Snapshot = {
  at, agent: true, otherFailures: 0, services: { 'aegis.service': 'active' },
  containers: {
    'hako-api-1': { state: 'running', health: 'healthy', restarts: 0 },
    'playra-coturn': { state: 'running', health: 'none', restarts: 0 },
  },
  backup: { timer: 'active', next: at + 60000, result: 'success', running: false,
    started: at - 8000, finished: at - 2000, fileAt: at - 7000, verified: at - 3000,
    count: 7, size: 1024, readable: true, history: [] },
  cleanup: { running: false, next: at + 1000, result: 'success', history: [] },
}

test('preserves measurements, distinguishes unprobed TURN and logs cleanup failure only once', () => {
  const failed = structuredClone(snapshot)
  failed.cleanup.result = 'exit-code'
  failed.containers['hako-api-1'].cpu = 0
  const first = assess(failed, at, [])
  assert.equal(first.containers[0].cpu, 0)
  assert.equal(first.containers.filter(c => c.unprobed).length, 1)
  assert.deepEqual(first.cleanup?.issues, ['Docker 清理失败'])
  const second = assess(failed, at + 1000, first.events)
  assert.equal(second.events.length, 1)
  assert.equal(assess(snapshot, at + 2000, second.events).events[0].end, at + 2000)
})

test('agent and container failures survive a stale snapshot and close only on a fresh recovery', () => {
  const broken = structuredClone(snapshot)
  broken.agent = false
  broken.containers['hako-api-1'].health = 'unhealthy'
  const one = assess(broken, at, [])
  assert.deepEqual(one.events.map(e => e.message), ['阿里云盾：核心进程缺失', 'Hako API：检查失败'])
  const repeated = assess(broken, at + 10000, one.events)
  assert.equal(repeated.events.length, 2)
  const lost = assess(snapshot, at + 100000, repeated.events)
  assert.equal(lost.events.filter(e => !e.end).length, 3)
  assert.equal(lost.backup, null)
  const ok = assess({ ...snapshot, at: at + 110000 }, at + 110000, lost.events)
  assert.equal(ok.events.filter(e => !e.end).length, 0)
  assert.equal(ok.containers[1].status, '运行中 · 无探针')
  assert.equal(assess({ ...snapshot, services: { 'aegis.service': 'failed' } }, at, []).events.length, 1)
})

test('a successful job must have a recent, readable file and matching OSS verification', () => {
  const b = snapshot.backup
  assert.deepEqual(checkBackup(b, at).issues, [])
  for (const patch of [{ timer: 'inactive' }, { result: 'exit-code' }, { readable: false },
    { size: 0 }, { verified: b.fileAt - 1 }, { fileAt: at - 27 * 3600000 }, { next: 0 }]) {
    assert.ok(checkBackup({ ...b, ...patch }, at).issues.length)
  }
  assert.equal(checkBackup({ ...b, running: true, verified: 0 }, at).issues.length, 0)
  assert.equal(checkBackup({ ...b, running: true }, at + 3600000).issues.length, 1)
})

test('sustained thresholds, interrupted periods, no repeated warnings and recovery', () => {
  const pending: Partial<Record<Metric, number>> = {}
  let events: Incident[] = []
  const tick = (at: number, available: number, cpu: number, disk: number) => {
    events = evaluateAlerts(events, pending, at, { available, cpu, disk })
    return events.filter(e => !e.end).map(e => e.metric).sort()
  }
  assert.deepEqual(tick(100, 299, 85, 75), ['disk'])
  assert.deepEqual(tick(200000, 300, 90, 74), [])
  assert.deepEqual(tick(300100, 299, 85, 74), ['cpu'])
  assert.deepEqual(tick(600100, 299, 90, 74), ['available', 'cpu'])
  assert.deepEqual(tick(610100, 299, 90, 74), ['available', 'cpu'])
  assert.deepEqual(tick(620100, 500, 10, 74), [])
  assert.equal(events.length, 3)
  assert.equal(events[2].end, 200000)
})

test('sysstat uses available memory, excludes IO wait, ignores other interfaces and preserves missing disk', () => {
  const rows = importSar(`# h;i;t;CPU
h;600;1;-1;3;0;2;4;0;91
# h;i;t;kbmemfree
h;600;1;123;512000
# h;i;t;IFACE
h;600;1;eth0;0;0;4;8
h;600;1;lo;0;0;5;4`, 1000)
  assert.deepEqual(rows, [{ at: 1000, cpu: 5, memory: 50, disk: null, rx: 4096, tx: 8192 }])
  assert.equal(mean([rows[0], { ...rows[0], cpu: 15 }]).cpu, 10)
})
