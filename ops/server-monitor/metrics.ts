import type { Health } from './health.ts'

export type Point = {
  at: number
  cpu: number
  memory: number
  disk: number | null
  rx: number
  tx: number
}

export const rules = {
  cpu: { label: 'CPU 使用率', limit: 85, duration: 300, unit: '%' },
  available: { label: '可用内存', limit: 300, duration: 300, unit: 'MiB' },
  disk: { label: '系统盘使用率', limit: 75, duration: 0, unit: '%' },
}
export type Metric = keyof typeof rules
export type Incident = { metric: Metric; start: number; end: number | null }
export type Live = {
  point: Point
  cores: number
  total: number
  available: number
  freeDisk: number
  totalDisk: number
  swap: number
  swapTotal: number
  uptime: number
  load: number[]
  events: Incident[]
  health: Health
  rules: typeof rules
}

export function evaluateAlerts(events: Incident[], since: Partial<Record<Metric, number>>,
  at: number, values: Record<Metric, number>) {
  for (const key of Object.keys(rules) as Metric[]) {
    const { limit, duration } = rules[key]
    const active = events.find(e => e.metric === key && !e.end)
    const over = key === 'available' ? values[key] < limit : values[key] >= limit
    if (over) {
      since[key] ??= at
      if (!active && at - since[key] >= duration * 1000) {
        events.unshift({ metric: key, start: at, end: null })
      }
    } else {
      delete since[key]
      if (active) active.end = at
    }
  }
  return events.filter((e, i) => !e.end || (i < 50 && at - e.end < 7 * 86400000))
}

export const round = (n: number) => Math.round(n * 100) / 100
export function mean(batch: Point[]): Point {
  const avg = (key: 'cpu' | 'memory' | 'rx' | 'tx') =>
    round(batch.reduce((s, p) => s + p[key], 0) / batch.length)
  const last = batch[batch.length - 1]
  return { at: last.at, cpu: avg('cpu'), memory: avg('memory'), disk: last.disk, rx: avg('rx'), tx: avg('tx') }
}

// sadf -d -U, from this host only. No disk-occupancy series exists before installation.
export function importSar(text: string, totalMiB: number): Point[] {
  const samples = new Map<number, Partial<Point>>()
  let kind = ''
  for (const line of text.split('\n')) {
    const cols = line.split(';')
    if (line.startsWith('#')) {
      kind = cols[3]
      continue
    }
    const at = Number(cols[2]) * 1000
    if (!Number.isFinite(at)) continue
    const p = samples.get(at) ?? { at, disk: null }
    if (kind === 'CPU' && cols[3] === '-1') p.cpu = round(100 - Number(cols[9]) - Number(cols[7]))
    if (kind === 'kbmemfree') p.memory = round(100 * (1 - Number(cols[4]) / 1024 / totalMiB))
    if (kind === 'IFACE' && cols[3] === 'eth0') {
      p.rx = round(Number(cols[6]) * 1024)
      p.tx = round(Number(cols[7]) * 1024)
    }
    samples.set(at, p)
  }
  return [...samples.values()].filter((p): p is Point =>
    [p.cpu, p.memory, p.rx, p.tx].every(Number.isFinite)).sort((a, b) => a.at - b.at)
}
