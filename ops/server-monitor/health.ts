type Archive = { fileAt: number; size: number; readable: boolean; verified: number }
export type Backup = Archive & {
  timer: string; next: number; result: string | null; running: boolean
  started: number; finished: number; count: number; history: Archive[]
}

type Cleanup = {
  next: number; running: boolean; result: string | null
  history: { at: number; result: string; cache: number | null; images: number | null; delta: number | null }[]
}

type Resources = { started?: number | null; cpu?: number | null; memory?: number | null }
export type Snapshot = {
  at: number
  containers: Record<string, Resources & { state: string; health: string; restarts: number }>
  services: Record<string, string>
  agent: boolean
  otherFailures: number
  backup: Backup
  cleanup: Cleanup
}

export type Check = Resources & {
  name: string; status: string; ok: boolean; restarts?: number; unprobed?: boolean
  project?: 'Hako' | 'Playra' | '监控'
}
export type Issue = { message: string; start: number; end: number | null }
export type Health = {
  at: number
  containers: Check[]
  services: Check[]
  backup: (Backup & { confirmed: boolean; issues: string[] }) | null
  cleanup: (Cleanup & { issues: string[] }) | null
  events: Issue[]
}

const names: Record<string, string> = {
  'hako-api-1': 'Hako API', 'hako-xhs-login-1': '小红书登录', 'hako-xhs-spider-1': '小红书查询',
  'playra-backend': 'Playra API', 'playra-coturn': 'Playra TURN', 'hako-monitor-collector-1': '资源监控',
  'nginx.service': 'Nginx', 'postgresql@16-main.service': 'PostgreSQL', 'redis-server.service': 'Redis',
  'docker.service': 'Docker', 'ssh.service': 'SSH', 'aegis.service': '阿里云盾',
  'cloudmonitor.service': '阿里云监控', 'hako-docker-clean.timer': 'Docker 周清理定时器',
}

const states: Record<string, string> = {
  healthy: '健康', unhealthy: '检查失败', starting: '启动中', restarting: '重启中', missing: '未找到',
  unknown: '未知', paused: '已暂停', exited: '已退出', dead: '已停止', inactive: '未运行',
  failed: '失败', activating: '启动中', active: '运行中', none: '运行中 · 无探针',
}

const hour = 3600000
export function checkBackup(b: Backup, at: number) {
  const issues: string[] = []
  const confirmed = b.fileAt > 0 && b.verified >= b.fileAt &&
    (!b.finished || b.verified <= b.finished + 1000)
  if (b.timer !== 'active' || (!b.next && !b.running)) issues.push('备份定时器异常')
  if (b.running) {
    if (at - b.started > hour) issues.push('数据库备份超过 1 小时')
  } else {
    if (b.result && b.result !== 'success') issues.push('数据库备份任务失败')
    if (!b.fileAt || !b.size) issues.push('数据库备份缺失')
    else {
      if (at - b.fileAt > 26 * hour) issues.push('数据库备份超过 26 小时')
      if (!b.readable) issues.push('备份目录不可读')
      if (!confirmed) issues.push('最新备份未确认 OSS 回读')
    }
  }
  return { ...b, confirmed, issues }
}

export function assess(snapshot: Snapshot | null, at: number, previous: Issue[]): Health {
  const events = previous.slice()
  const stale = '主机巡检数据已中断'
  const health: Health = { at: 0, containers: [], services: [], backup: null, cleanup: null, events }
  const problems = new Set<string>()
  if (!snapshot || Math.abs(at - snapshot.at) > 90000) {
    problems.add(stale)
    // A failed probe is not evidence of recovery.
    for (const event of previous) if (!event.end) problems.add(event.message)
  } else {
    health.at = snapshot.at
    for (const [id, item] of Object.entries(snapshot.containers)) {
      const name = names[id] ?? id
      const code = item.state === 'running' ? item.health : item.state
      const ok = item.state === 'running' && (code === 'healthy' || (id === 'playra-coturn' && code === 'none'))
      const status = states[code] ?? code
      const project = id === 'hako-monitor-collector-1' ? '监控' : id.startsWith('playra-') ? 'Playra' : 'Hako'
      health.containers.push({ name, project, status, ok, unprobed: code === 'none', restarts: item.restarts,
        started: item.started, cpu: item.cpu, memory: item.memory })
      if (!ok) problems.add(name + '：' + status)
    }
    for (const [id, state] of Object.entries(snapshot.services)) {
      const name = names[id] ?? id
      const incomplete = id === 'aegis.service' && !snapshot.agent
      const ok = state === 'active' && !incomplete
      const status = incomplete ? '核心进程缺失' : states[state] ?? state
      health.services.push({ name, status, ok })
      if (!ok) problems.add(name + '：' + status)
    }
    if (snapshot.otherFailures) problems.add('其他系统服务失败：' + snapshot.otherFailures + ' 项')
    health.backup = checkBackup(snapshot.backup, at)
    for (const problem of health.backup.issues) problems.add(problem)
    const cleanup = snapshot.cleanup
    const issues = []
    if (!cleanup.running) {
      if (!cleanup.next) issues.push('Docker 清理未安排')
      if ((cleanup.result && cleanup.result !== 'success') || cleanup.history[0]?.result === 'failed') {
        issues.push('Docker 清理失败')
      }
    }
    health.cleanup = { ...cleanup, issues }
    for (const issue of issues) problems.add(issue)
  }
  for (const event of events) {
    if (!event.end && !problems.delete(event.message)) event.end = at
  }
  for (const message of problems) events.unshift({ message, start: at, end: null })
  health.events = events.filter((event, i) => !event.end || (i < 50 && at - event.end < 168 * hour))
  return health
}
