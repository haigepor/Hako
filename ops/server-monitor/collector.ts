import { existsSync, readFileSync, renameSync, statfsSync, writeFileSync } from 'node:fs'
import { setTimeout as wait } from 'node:timers/promises'
import { assess, type Snapshot } from './health.ts'
import { evaluateAlerts, importSar, mean, round, rules, type Live, type Metric, type Point } from './metrics.ts'

const read = (path: string) => readFileSync(path, 'utf8')
function save(path: string, data: unknown) {
  writeFileSync(path + '.tmp', JSON.stringify(data), { mode: 0o640 })
  renameSync(path + '.tmp', path)
}
function counters() {
  const cpu = read('/proc/stat').split('\n', 1)[0].trim().split(/\s+/).slice(1, 9).map(Number)
  const ticks = cpu.reduce((sum, n) => sum + n, 0)
  return {
    ticks, busy: ticks - cpu[3] - cpu[4], elapsed: performance.now(),
    rx: Number(read('/counters/rx_bytes')), tx: Number(read('/counters/tx_bytes')),
  }
}
function memory() {
  const fields = new Map(Array.from(read('/proc/meminfo').matchAll(/^(\w+):\s+(\d+) kB/gm),
    m => [m[1], Number(m[2]) / 1024]))
  return { total: fields.get('MemTotal')!, available: fields.get('MemAvailable')!,
    swapTotal: fields.get('SwapTotal')!, swap: fields.get('SwapTotal')! - fields.get('SwapFree')! }
}
const minute = 60000
function logChanges(type: string, at: number, events: { start: number; end: number | null }[]) {
  for (const event of events) {
    if (event.start === at || event.end === at) {
      console.log(JSON.stringify({ type, state: event.end ? 'recovered' : 'alert', ...event }))
    }
  }
}
const historyPath = '/data/history.json'
const livePath = '/data/live.json'
const cores = read('/proc/stat').match(/^cpu\d+ /gm)!.length
let history: Point[] = existsSync(historyPath) ? JSON.parse(read(historyPath))
  : existsSync('/data/bootstrap.sar') ? importSar(read('/data/bootstrap.sar'), memory().total) : []
const saved: Live | undefined = existsSync(livePath) ? JSON.parse(read(livePath)) : undefined
let events = saved?.events ?? []
let issues = saved?.health?.events ?? []
const pending: Partial<Record<Metric, number>> = {}
let previous = counters()
let batch: Point[] = []
await wait(1000)

while (true) {
  const next = counters()
  const seconds = (next.elapsed - previous.elapsed) / 1000
  const at = Date.now()
  const mem = memory()
  const fs = statfsSync('/data')
  const used = fs.blocks - fs.bfree
  const disk = round(100 * used / (used + fs.bavail))
  const cpu = round(100 * (next.busy - previous.busy) / (next.ticks - previous.ticks))
  const point: Point = { at, cpu, memory: round(100 * (1 - mem.available / mem.total)), disk,
    rx: Math.max(0, Math.round((next.rx - previous.rx) / seconds)),
    tx: Math.max(0, Math.round((next.tx - previous.tx) / seconds)) }
  previous = next
  if (!Object.values(point).every(Number.isFinite)) throw Error('Invalid system counters')
  if (seconds > 30) {
    for (const key of Object.keys(pending) as Metric[]) delete pending[key]
    batch = []
  }
  events = evaluateAlerts(events, pending, at, { cpu, disk, available: mem.available })
  logChanges('resource', at, events)
  let snapshot: Snapshot | null = null
  try {
    snapshot = JSON.parse(read('/host/checks.json'))
  } catch {
    // Keep resource sampling and raise a host-check alert if the system timer stops publishing.
  }
  const health = assess(snapshot, at, issues)
  issues = health.events
  logChanges('service', at, issues)
  const live: Live = { point, ...mem, cores, rules, events, health,
    uptime: Math.floor(Number(read('/proc/uptime').split(' ')[0])),
    load: read('/proc/loadavg').split(' ').slice(0, 3).map(Number),
    totalDisk: fs.blocks * fs.bsize, freeDisk: fs.bavail * fs.bsize }
  save(livePath, live)
  batch.push(point)
  if (history.length === 0 || !existsSync(historyPath) || at - history[history.length - 1].at >= minute) {
    history.push(mean(batch))
    batch = []
    // Keep per-minute detail for the last hour, then one sample per ten minutes.
    const cutoff = Math.floor((at - 60 * minute) / (10 * minute)) * 10 * minute
    const buckets = new Map<number, Point[]>()
    for (const p of history) {
      if (p.at < at - 7 * 86400000) continue
      const key = p.at >= cutoff ? p.at : Math.floor(p.at / (10 * minute))
      if (!buckets.has(key)) buckets.set(key, [])
      buckets.get(key)!.push(p)
    }
    history = Array.from(buckets.values(), points => points.length === 1 ? points[0] : mean(points))
    save(historyPath, history)
  }
  await wait(10000)
}
