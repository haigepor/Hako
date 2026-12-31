import type { Live, Point, Metric } from './metrics.ts'
import type { Check, Health } from './health.ts'

// Provided by the existing admin page. Its API helper also locks the UI on session expiry.
declare function api(path: string): Promise<unknown>
declare function showStorage(show: boolean): void

const byId = (id: string) => document.getElementById(id)!
const dashboard = byId('dashboard')
const tab = document.createElement('button')
tab.id = 'server-tab'
tab.textContent = '服务器监控'
tab.setAttribute('aria-controls', 'server')
tab.setAttribute('aria-pressed', 'false')
byId('tabs').append(tab)
const pane = document.createElement('section')
pane.id = 'server'
pane.hidden = true
dashboard.append(pane)

const metrics = ['cpu', 'memory', 'disk', 'network'] as const
type Chart = typeof metrics[number]
const names = { cpu: 'CPU 使用率', memory: '内存使用率', disk: '系统盘使用率', network: '网络吞吐' }
const colors = { cpu: '#006fee', memory: '#7354ce', disk: '#148473', network: '#006fee' }
const hour = 3600000
let metric: Chart = 'cpu'
let hours = 24
let latest: Live | undefined
let history: Point[] = []

pane.innerHTML = `
<style>
#server-tab[data-alert]::after{content:"";display:inline-block;width:8px;height:8px;margin-left:6px;border-radius:50%;background:#e64054}
#server{font-variant-numeric:tabular-nums}
#server .live{display:flex;align-items:center;gap:8px;color:#17735b}
#server .live:before{content:"";width:8px;height:8px;border-radius:50%;background:currentColor}
#server[data-stale] .live,#server .error{color:#ac3b22}
#server .metrics{display:grid;grid-template-columns:repeat(4,1fr);gap:12px;margin:22px 0 18px}
#server .metric{text-align:left;min-width:0;padding:18px;background:white;border-radius:19px;border:2px solid transparent;color:inherit;box-shadow:0 4px 22px #233f7208}
#server .metric[aria-pressed=true]{border-color:var(--series);color:var(--series)}
#server .metric strong{display:block;margin:7px 0 3px;font-size:clamp(21px,2.6vw,28px);letter-spacing:-.6px;line-height:1.4}
#server small{font-size:13px;font-weight:400;color:var(--muted)}
#server article{margin-top:16px;padding:23px 25px}
#server h2{font-size:17px}
#server .ranges{display:flex;padding:3px;background:#f2f6fb;border-radius:14px}
#server .ranges button{background:none;padding:0 14px;color:var(--muted);min-height:38px;border-radius:11px}
#server .ranges [aria-pressed=true]{color:#005fcf;background:white;box-shadow:0 2px 4px #12345a12}
#server #readout{margin:12px 0 0;display:flex;flex-wrap:wrap;gap:4px 20px;min-height:24px}
#server #readout b{font-weight:600;color:#243955}
#server #readout span:before{content:"";background:var(--dot);display:inline-block;border-radius:50%;width:8px;height:8px;margin-right:6px}
#server .chart{position:relative;margin-top:10px}
#server canvas{display:block;touch-action:pan-y;width:100%;height:242px;cursor:crosshair}
#server #point-info{pointer-events:none;position:absolute;background:#122b48f5;color:white;box-shadow:0 6px 20px #10294c24;border-radius:12px;font-size:13px;padding:10px 14px;white-space:pre;line-height:1.7}
#server .foot{border-top:1px solid #edf1f6;margin-top:12px;padding-top:15px;display:flex;gap:8px 24px;flex-wrap:wrap}
#server .foot b{font-weight:600;color:#263952}
#server .warnings:not(:empty){margin-top:14px;color:#ad3528;background:#fff0ec;border-radius:14px;padding:12px 16px}
#server #checks{padding:0;overflow:hidden}
#server .summaries{display:grid;grid-template-columns:repeat(4,1fr);padding:6px;gap:4px}
#server .summaries button{padding:12px 14px;text-align:left;display:grid;grid-template-columns:1fr auto;gap:3px;color:inherit;background:white;border-radius:17px}
#server .summaries button:is(:hover,[aria-expanded=true]){background:#f0f6ff;color:#0057ba}
#server .summaries button:focus-visible{outline-offset:-3px}
#server .summaries small{grid-column:1/-1}
#server .summaries button:after{content:"";grid-area:1/2;align-self:center;border:solid currentColor;border-width:0 1.5px 1.5px 0;width:6px;height:6px;transform:rotate(45deg);margin:0 4px 4px}
#server .summaries button[aria-expanded=true]:after{transform:rotate(225deg);margin-top:6px}
#server .summaries b:before{content:"";display:inline-block;width:8px;height:8px;border-radius:50%;background:#0aa77b;margin:0 8px 1px 0}
#server .summaries [data-bad] b:before{background:#d53648}
#server .summaries [data-partial] b:before{background:#ce850a}
#server [data-bad] :is(small,strong),#server .checks-list [data-bad]{color:#b52339}
#server .check-detail{padding:0 22px 16px}
#server .checks-list{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:28px}
#server .check-line{display:flex;flex-wrap:wrap;align-items:center;gap:6px;font-size:14px;padding:10px 0;border-top:1px solid #edf1f6}
#server .check-line strong{font-weight:600;margin-left:auto;color:#13735b}
#server .check-line[data-bad] strong{color:inherit}
#server #check-time{margin-top:6px;font-size:13px}
#server .sheet{margin-top:10px;overflow-x:auto}
#server .sheet table{font-size:14px;text-align:right;border-collapse:collapse;width:100%;white-space:nowrap}
#server .sheet :is(td,th){padding:10px 8px;border-top:1px solid #edf1f6}
#server .sheet :is(td,th):first-child{text-align:left;padding-left:0}
#server .sheet th{font-weight:500;font-size:13px;color:var(--muted);background:#f8fafd}
#server .sheet th:first-child{padding-left:8px}
#server .sheet td:first-child{font-weight:600}
#server .sheet .good{color:#13735b}
#server .sheet .pending{color:#985400}
#server .sheet .bad{color:#b52339}
#server .bar{display:inline-block;vertical-align:middle;margin-right:9px;width:60px;height:5px;background:#edf2fa;border-radius:4px;overflow:hidden}
#server .bar i{display:block;background:#3988ed;height:100%;border-radius:4px}
#server .summary-line{padding:14px 0 6px;display:flex;align-items:center;justify-content:space-between;flex-wrap:wrap;gap:10px}
#server .summary-line .ranges button{min-height:34px}
#server .sheet p{margin:9px 0 4px}
#server #server-events:empty:before{display:block;content:"近 7 天暂无预警";padding:14px 0 0;color:var(--muted);font-size:14px}
#server .rules{margin:13px 0;display:grid;gap:8px}
#server .rule{font-size:14px;display:flex;align-items:center;gap:12px}
#server .rule b{margin-left:auto;color:#13735b;font-weight:600}
#server .rule b.warn{color:#af3421}
#server summary{font-size:14px;color:var(--muted);cursor:pointer}
#server details{padding-top:12px;border-top:1px solid #edf1f6}
#server details p{margin-top:8px}
#server :focus-visible{outline:3px solid #90bfff;outline-offset:2px}
@media(max-width:740px){
#tabs{width:100%;gap:2px}#tabs button{flex:1;padding:0 3px;font-size:13px}
#server .metrics{grid-template-columns:repeat(2,1fr);gap:10px;margin:16px 0}
#server .metric{padding:13px 10px}
#server article{padding:18px 15px}
#server .ranges{margin:5px 0 0;width:100%}#server .ranges button{flex:1;padding:0 6px}
#server .live{margin-left:0;width:100%}#server small{font-size:12px}
#server .rule b{flex:none}#server .foot{gap:6px 16px}
#server .summaries{padding:5px;gap:2px;grid-template-columns:repeat(2,1fr)}
#server .summaries button{padding:10px;font-size:13px;border-radius:13px}
#server .sheet table{font-size:13px}
#server .sheet :is(td,th){padding:9px 5px}
#server .sheet td:first-child{background:white}
#server .sheet :is(td,th):first-child{position:sticky;left:0;box-shadow:1px 0 #edf1f6;padding-right:9px}
#server .sheet .bar{display:none}
#server .sheet .summary-line .ranges{width:auto}
#server .sheet .summary-line .ranges button{padding:0 10px}
#server #readout{font-size:13px;gap:5px 10px}
#server .table-scroll{overflow-x:auto}
#server .summaries b:before{margin-right:4px;width:6px;height:6px}
#server .check-detail{padding:0 15px 12px}
#server .checks-list{grid-template-columns:1fr}
#server .check-line{font-size:13px}
}
</style>
<div class="row"><h1>服务器监控</h1><p class="end live" id="sample-time" role="status">正在读取…</p></div>
<div class="warnings" id="server-warnings" role="alert"></div>
<div id="server-content" hidden>
  <article id="checks" aria-label="运行检查">
    <div class="summaries">
      <button id="containers-head" aria-expanded="false" aria-controls="check-detail"><b>容器</b><small></small></button>
      <button id="services-head" aria-expanded="false" aria-controls="check-detail"><b>系统服务</b><small></small></button>
      <button id="backup-head" aria-expanded="false" aria-controls="check-detail"><b>数据库备份</b><small></small></button>
      <button id="cleanup-head" aria-expanded="false" aria-controls="check-detail"><b>Docker 清理</b><small></small></button>
    </div>
    <div class="check-detail" id="check-detail" hidden>
      <div class="checks-list" id="check-lines"></div>
      <div class="sheet" id="check-sheet" hidden>
        <div class="summary-line"><p id="sheet-label"></p><div class="ranges" id="ranking-sort" role="group" aria-label="资源排序">
          <button id="sort-memory" aria-pressed="true">内存</button><button id="sort-cpu" aria-pressed="false">CPU</button>
        </div></div>
        <div class="table-scroll" id="sheet-table"></div>
        <p id="sheet-note"></p>
      </div>
      <p id="check-time"></p>
    </div>
  </article>
  <div class="metrics" role="group" aria-label="选择趋势指标">
    ${metrics.map(m => `<button class="metric" id="metric-${m}" style="--series:${colors[m]}" aria-controls="trend">${names[m]}<strong></strong><small></small></button>`).join('')}
  </div>
  <article id="trend">
    <div class="row"><h2 id="trend-name"></h2>
    <div class="end ranges" role="group" aria-label="趋势时间范围">
      <button data-hours="1">1 小时</button><button data-hours="24">24 小时</button><button data-hours="168">7 天</button>
    </div></div>
    <p id="readout"></p><p id="history-error" class="error" role="alert"></p>
    <div class="chart"><canvas id="plot" tabindex="0" aria-label="趋势图，用左右方向键查看各个采样点"></canvas>
      <div id="point-info" hidden role="status"></div>
    </div>
    <p class="foot" id="host-facts"></p>
  </article>
  <article>
    <div class="row"><h2>运行预警</h2><button id="server-notify" class="end" hidden></button></div>
    <div class="rules" id="server-rules"></div>
    <p>每 30 秒巡检容器、系统服务、数据库备份和 Docker 清理。桌面提醒需保持后台登录；关闭页面后，服务器仍记录预警与恢复时间。</p>
    <details><summary id="event-count"></summary><div id="server-events"></div></details>
  </article>
</div>`

const canvas = byId('plot') as HTMLCanvasElement
const context = canvas.getContext('2d')!
const ranges = pane.querySelectorAll<HTMLButtonElement>('[data-hours]')
const time = new Intl.DateTimeFormat('zh-CN', {
  timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false,
}).format
const rate = (v: number) => v >= 125000 ? (v / 125000).toFixed(2) + ' Mbps' : (v / 125).toFixed(1) + ' Kbps'
const percent = (v: number) => v.toFixed(1) + '%'
const gib = (v: number) => (v / 2 ** 30).toFixed(1)
let selection: number | null = null
let visible: Point[] = []
const left = 49, right = 22
const tooltip = byId('point-info')
const outgoingColor = '#148473'
const clock = (at: number) => time(at).slice(6, 11)

function closest(at: number) {
  return visible.reduce((i, p, j) => Math.abs(p.at - at) < Math.abs(visible[i].at - at) ? j : i, 0)
}

function draw() {
  if (!latest || pane.hidden || !canvas.clientWidth) return
  const end = latest.point.at
  const start = end - hours * hour
  const kind = metric
  visible = history.filter(p => p.at >= start && p.at < end && (kind !== 'disk' || p.disk !== null))
  visible.push(latest.point)
  const network = kind === 'network'
  const series = visible.map(p => kind === 'network' ? p.rx : p[kind]!)
  const outgoing = network ? visible.map(p => p.tx) : []
  const peak = Math.max(...series, ...outgoing)
  const unit = network ? (peak >= 125000 ? 125000 : 125) : 1
  const low = Math.min(...series)
  const zoom = kind === 'memory' || kind === 'disk'
  const padding = Math.max(1, (peak - low) * 0.12)
  const floor = zoom ? Math.max(0, Math.floor(low - padding)) : 0
  const ceiling = zoom ? Math.min(100, Math.ceil(peak + padding)) :
    network ? Math.max(1, Math.ceil(peak / unit * 1.05)) : Math.min(100, Math.max(4, Math.ceil(peak / 3.8) * 4))

  function extreme(values: number[], value: number, label: string, color: string) {
    const at = visible[values.lastIndexOf(value)].at
    const span = document.createElement('span')
    span.style.setProperty('--dot', color)
    const strong = document.createElement('b')
    strong.textContent = network ? rate(value) : percent(value)
    span.append(label + ' ', strong, ' · ' + (hours === 1 ? clock(at) : time(at).slice(0, 11)))
    return span
  }
  const readout = byId('readout')
  readout.replaceChildren(extreme(series, Math.max(...series), network ? '入站峰值' : '峰值', colors[kind]),
    network ? extreme(outgoing, Math.max(...outgoing), '出站峰值', outgoingColor) :
      extreme(series, low, '最低', '#94a6be'))
  if (kind === 'disk' && visible[0].at - start > 11 * 60000) {
    readout.append('自 ' + time(visible[0].at).slice(0, 11) + ' 起记录')
  }

  const w = canvas.clientWidth, h = canvas.clientHeight
  const scale = window.devicePixelRatio || 1
  canvas.width = w * scale
  canvas.height = h * scale
  context.scale(scale, scale)
  const bottom = h - 28, top = network ? 28 : 14
  const x = (at: number) => left + (w - left - right) * (at - start) / (end - start)
  const y = (v: number) => bottom - (bottom - top) * (v / unit - floor) / (ceiling - floor)
  context.font = '12px system-ui'
  context.fillStyle = '#62748b'
  context.textAlign = 'right'
  if (network) context.fillText(unit === 125000 ? 'Mbps' : 'Kbps', left - 8, 12)
  for (let i = 0; i <= 4; i++) {
    const v = floor + (ceiling - floor) * i / 4
    const lineY = y(v * unit)
    context.fillStyle = '#e7eef6'
    context.fillRect(left, lineY, w - left - right, 1)
    context.fillStyle = '#62748b'
    context.fillText(v + (network ? '' : '%'), left - 8, lineY + 4, 40)
  }
  context.textAlign = 'center'
  if (hours === 168) {
    // Label the visible part of each Beijing calendar day, including partial days at either end.
    const day = 24 * hour
    const first = Math.floor((start + 8 * hour) / day) * day - 8 * hour
    let last = -Infinity
    for (let at = first; at < end; at += day) {
      const center = (Math.max(start, at) + Math.min(end, at + day)) / 2
      if (x(center) - last < 43) continue
      last = x(center)
      context.fillText(time(center).slice(0,5), last, h - 5)
    }
  } else {
    const divisions = w < 500 ? 3 : 6
    for (let i = 0; i <= divisions; i++) {
      const at = start + (end - start) * i / divisions
      context.fillText(clock(at), x(at), h - 5)
    }
  }

  const index = selection === null ? visible.length - 1 : closest(selection)
  const point = visible[index]
  const cursor = x(point.at)
  tooltip.hidden = selection === null
  if (selection !== null) {
    tooltip.textContent = time(point.at) + '\n' + (network ?
      '入站  ' + rate(point.rx) + '\n出站  ' + rate(point.tx) : names[kind] + '  ' + percent(series[index]))
    const width = tooltip.offsetWidth
    tooltip.style.left = Math.max(0, cursor + width + 12 > w ? cursor - width - 12 : cursor + 12) + 'px'
    tooltip.style.top = Math.max(0, Math.min(bottom - tooltip.offsetHeight, y(series[index]) - 32)) + 'px'
    context.setLineDash([4, 4])
    context.strokeStyle = '#829abc'
    context.beginPath()
    context.moveTo(cursor, top)
    context.lineTo(cursor, bottom)
    context.stroke()
    context.setLineDash([])
  }
  function line(values: number[], color: string) {
    const fill = context.createLinearGradient(0, top, 0, bottom)
    fill.addColorStop(0, color + '38')
    fill.addColorStop(1, color + '04')
    context.fillStyle = fill
    context.strokeStyle = color
    context.lineWidth = 2
    context.lineJoin = 'round'
    let first = 0
    for (let i = 0; i < visible.length; i++) {
      if (first === i) {
        context.beginPath()
        context.moveTo(x(visible[i].at), y(values[i]))
      } else context.lineTo(x(visible[i].at), y(values[i]))
      if (visible[i + 1] && visible[i + 1].at - visible[i].at <= 11 * 60000) continue
      context.stroke()
      context.lineTo(x(visible[i].at), bottom)
      context.lineTo(x(visible[first].at), bottom)
      context.fill()
      first = i + 1
    }
    context.fillStyle = color
    context.strokeStyle = 'white'
    context.beginPath()
    context.arc(cursor, y(values[index]), 4.5, 0, Math.PI * 2)
    context.fill()
    context.stroke()
  }
  line(series, colors[kind])
  if (network) line(outgoing, outgoingColor)
}

function choose() {
  selection = null
  byId('trend-name').textContent = names[metric] + '趋势'
  for (const m of metrics) byId('metric-' + m).setAttribute('aria-pressed', String(m === metric))
  for (const button of ranges) button.setAttribute('aria-pressed', String(Number(button.dataset.hours) === hours))
  draw()
}
for (const m of metrics) byId('metric-' + m).onclick = () => { metric = m; choose() }
for (const button of ranges) button.onclick = () => { hours = Number(button.dataset.hours); choose() }
new ResizeObserver(draw).observe(canvas)
canvas.onpointermove = canvas.onpointerdown = e => {
  if (!latest || !visible.length) return
  const target = latest.point.at - hours * hour * (1 - (e.offsetX - left) / (canvas.clientWidth - left - right))
  const nearest = visible[closest(target)].at
  if (selection === nearest) return
  selection = nearest
  draw()
}
function clearCursor() { selection = null; draw() }
canvas.onpointerleave = e => { if (e.pointerType !== 'touch') clearCursor() }
canvas.onblur = clearCursor
canvas.onkeydown = e => {
  if (e.key === 'Escape') return clearCursor()
  if (!visible.length || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return
  e.preventDefault()
  const current = selection === null ? visible.length - 1 : closest(selection)
  selection = visible[Math.min(visible.length - 1, Math.max(0, current + (e.key === 'ArrowLeft' ? -1 : 1)))].at
  draw()
}

const sections = ['containers', 'services', 'backup', 'cleanup'] as const
type Section = typeof sections[number]
let expanded: Section | null = null
let rank: 'memory' | 'cpu' = 'memory'
for (const key of sections) {
  byId(key + '-head').onclick = () => {
    expanded = expanded === key ? null : key
    if (latest) renderChecks(latest.health)
  }
}
for (const key of ['memory', 'cpu'] as const) {
  byId('sort-' + key).onclick = () => {
    rank = key
    if (latest) renderChecks(latest.health)
  }
}

const sheet = byId('check-sheet')
const label = byId('sheet-label')
const note = byId('sheet-note')
const table = byId('sheet-table')
const stamp = byId('check-time')
const lines = byId('check-lines')
const diskSize = (n: number | null) => {
  if (n === null) return '未采集'
  const i = Math.min(4, Math.floor(Math.log10(Math.max(1, n)) / 3))
  return Number((n / 1000 ** i).toFixed(2)) + ' ' + ['B', 'kB', 'MB', 'GB', 'TB'][i]
}
function status(value: string, state: 'good' | 'pending' | 'bad') {
  const span = document.createElement('span')
  span.textContent = value
  span.className = state
  return span
}
function rows(headings: string[], data: (string | HTMLElement)[][]) {
  if (!data.length) {
    table.textContent = '暂无记录'
    return
  }
  const grid = document.createElement('table')
  const header = grid.createTHead().insertRow()
  for (const text of headings) {
    const th = document.createElement('th')
    th.scope = 'col'
    th.textContent = text
    header.append(th)
  }
  const body = grid.createTBody()
  for (const cells of data) {
    const tr = body.insertRow()
    for (const value of cells) tr.insertCell().append(value)
  }
  table.replaceChildren(grid)
}
function row(name: string, value: string, ok: boolean) {
  const line = document.createElement('div')
  line.className = 'check-line'
  line.toggleAttribute('data-bad', !ok)
  const state = document.createElement('strong')
  state.textContent = value
  line.append(name, state)
  lines.append(line)
}
function runningTime(ms: number) {
  const hours = Math.floor(ms / hour)
  if (hours >= 24) return Math.floor(hours / 24) + ' 天 ' + hours % 24 + ' 小时'
  if (hours) return hours + ' 小时'
  return ms < 60000 ? '不足 1 分钟' : Math.floor(ms / 60000) + ' 分钟'
}
function ranking(items: Check[], at: number) {
  const list = [...items].sort((a, b) => (b[rank] ?? -1) - (a[rank] ?? -1))
  const max = list[0]?.[rank] ?? 0
  const format = (n: number, key: typeof rank) => key === 'cpu' ? n.toFixed(2) + '%' : (n / 2 ** 20).toFixed(1) + ' MiB'
  function value(c: Check, key: typeof rank) {
    const n = c[key]
    if (n == null) return '—'
    if (rank !== key) return format(n, key)
    const cell = document.createElement('span')
    const bar = document.createElement('span')
    bar.className = 'bar'
    const fill = document.createElement('i')
    fill.style.width = (max ? n * 100 / max : 0) + '%'
    bar.append(fill)
    cell.append(bar, format(n, key))
    return cell
  }
  for (const key of ['memory', 'cpu']) byId('sort-' + key).setAttribute('aria-pressed', String(key === rank))
  label.textContent = ['Hako', 'Playra', '监控'].map(project => {
    const group = items.filter(c => c.project === project)
    const total = group.length && group.every(c => c[rank] != null)
      ? format(group.reduce((sum, c) => sum + c[rank]!, 0), rank) : '—'
    return project + ' ' + total
  }).join('　·　')
  rows(['容器', '内存', 'CPU', '状态', '重启', '已运行'], list.map(c => [
    c.name, value(c, 'memory'), value(c, 'cpu'),
    status(c.status, !c.ok ? 'bad' : c.unprobed ? 'pending' : 'good'),
    c.restarts == null ? '—' : c.restarts + ' 次', c.started ? runningTime(at - c.started) : '—',
  ]))
  note.textContent = 'CPU 以单核为 100%，内存扣除非活跃文件缓存。横条相对于排名第一的容器。'
}
function renderChecks(health: Health) {
  const { containers, services, backup, cleanup } = health
  const unavailable = !health.at || !backup || !cleanup
  const unprobed = containers.filter(c => c.unprobed).length
  function summary(key: Section, text: string, problems: number, partial = false) {
    const button = byId(key + '-head')
    button.toggleAttribute('data-bad', unavailable || !!problems)
    button.toggleAttribute('data-partial', !unavailable && !problems && partial)
    button.setAttribute('aria-expanded', String(key === expanded))
    button.querySelector('small')!.textContent = unavailable ? '数据中断' : problems ? problems + ' 项异常' : text
  }
  summary('containers', (containers.length - unprobed) + ' 健康' + (unprobed ? ' · ' + unprobed + ' 无探针' : ''),
    containers.filter(c => !c.ok).length, !!unprobed)
  summary('services', services.length + ' / ' + services.length + ' 正常', services.filter(c => !c.ok).length)
  summary('backup', backup?.running ? '正在备份' : backup?.fileAt ? clock(backup.fileAt) + ' 已校验' : '暂无记录',
    backup?.issues.length ?? 0)
  const last = cleanup?.history[0]
  summary('cleanup', cleanup?.running ? '清理中' : last ? time(last.at).slice(0,11) +
    (last.result === 'success' ? ' 成功' : ' 待确认') : '暂无记录', cleanup?.issues.length ?? 0, !last || last.result !== 'success')
  byId('check-detail').hidden = !expanded
  if (!expanded) return
  lines.replaceChildren()
  sheet.hidden = unavailable || expanded === 'services'
  byId('ranking-sort').hidden = expanded !== 'containers'
  if (unavailable) {
    stamp.textContent = '巡检数据不可用，请检查主机巡检定时器。'
    return
  }
  stamp.textContent = '最近巡检 ' + time(health.at) + ' · 北京时间'
  if (expanded === 'containers') ranking(containers, health.at)
  if (expanded === 'services') {
    for (const check of services) row(check.name, check.status, check.ok)
  }
  if (expanded === 'backup') {
    const good = backup.result === 'success' && !!backup.finished
    row('Hako · 最近任务', backup.running ? '进行中' : good ? '成功' : backup.finished ? '失败' : '暂无记录', backup.running || good)
    row('下次备份', backup.next ? time(backup.next) : '未安排', backup.timer === 'active' && !!backup.next)
    const files = backup.history.filter(f => health.at - f.fileAt <= 168 * hour)
    const confirmed = files.filter(f => f.verified).length
    label.textContent = '近 7 天 · 本地 ' + files.length + ' 份，OSS 回读已确认 ' + confirmed + ' 份'
    rows(['备份时间', '文件大小', '归档目录', 'OSS 回读'], files.map(f => [
      time(f.fileAt), (f.size / 1024).toFixed(1) + ' KiB',
      f.readable ? status('可读', 'good') : status('不可读', 'bad'),
      f.verified ? status(time(f.verified), 'good') : status('未确认', 'pending'),
    ]))
    note.textContent = '按文件名、大小和时间匹配回读日志。目录可读不代表已完成恢复演练。'
  }
  if (expanded === 'cleanup') {
    row('清理计划', '每周日 04:30', !!cleanup.next || cleanup.running)
    row('下次清理', cleanup.next ? time(cleanup.next) : '未安排', !!cleanup.next)
    label.textContent = '近 90 天的清理记录（最多 12 次）'
    rows(['开始时间', '结果', '构建缓存', '悬空镜像', 'Docker 合计', '系统盘可用变化'], cleanup.history.map((r, i) => [
      time(r.at), r.result === 'success' ? status('成功', 'good') : r.result === 'failed' ?
        status('失败', 'bad') : status(!i && cleanup.running ? '进行中' : '未确认', 'pending'),
      diskSize(r.cache), diskSize(r.images), diskSize(r.cache == null || r.images == null ? null : r.cache + r.images),
      r.delta == null ? '未采集' : (r.delta > 0 ? '+' : r.delta < 0 ? '−' : '') + diskSize(Math.abs(r.delta)),
    ]))
    note.textContent = '仅清理超过 72 小时未使用的构建缓存和创建超过 7 天的悬空镜像。系统盘变化也包含同期其他写入。'
  }
}

function render(data: Live) {
  const { point, total, available, cores, freeDisk, totalDisk, uptime, events, rules } = data
  function card(id: Chart, value: string, note: string) {
    const button = byId('metric-' + id)
    button.querySelector('strong')!.textContent = value
    button.querySelector('small')!.textContent = note
  }
  card('cpu', percent(point.cpu), cores + ' 核 · 负载 ' + data.load[0])
  card('memory', percent(point.memory), '可用 ' + Math.round(available) + ' / ' + Math.round(total) + ' MiB')
  card('disk', percent(point.disk!), '可用 ' + gib(freeDisk) + ' / ' + gib(totalDisk) + ' GiB')
  card('network', '↑ ' + rate(point.tx), '↓ ' + rate(point.rx) + ' · eth0')
  renderChecks(data.health)
  byId('host-facts').innerHTML = `<span>运行 <b>${Math.floor(uptime / 86400)} 天 ${Math.floor(uptime / 3600) % 24} 小时</b></span>
    <span>负载 (1 / 5 / 15 分钟) <b>${data.load.join(' / ')}</b></span>
    <span>Swap <b>${Math.round(data.swap)} / ${Math.round(data.swapTotal)} MiB</b></span>`
  byId('server-rules').replaceChildren(...(Object.keys(rules) as Metric[]).map(key => {
    const rule = rules[key]
    const row = document.createElement('div')
    row.className = 'rule'
    row.textContent = rule.label + (key === 'available' ? '低于 ' : '达到 ') + rule.limit + rule.unit +
      (rule.duration ? '，持续 ' + rule.duration / 60 + ' 分钟' : '，立即提醒')
    const state = document.createElement('b')
    const warning = events.some(e => !e.end && e.metric === key)
    state.classList.toggle('warn', warning)
    state.textContent = warning ? '预警中' : '未触发'
    row.append(state)
    return row
  }))
  const all = [...events.map(e => ({ ...e, message: rules[e.metric].label })), ...data.health.events]
    .sort((a, b) => b.start - a.start)
  byId('event-count').textContent = '近 7 天预警记录 · ' + all.length
  byId('server-events').replaceChildren(...all.map(e => {
    const p = document.createElement('p')
    p.textContent = time(e.start) + '　' + e.message + (e.end ? ' · 已恢复 ' + time(e.end) : ' · 预警中')
    return p
  }))
  byId('server-content').hidden = false
  draw()
}

const notifyButton = byId('server-notify')
function notifications() {
  return sessionStorage.getItem('serverNotify') === '1' && window.Notification?.permission === 'granted'
}
function updateButton() {
  notifyButton.hidden = !('Notification' in window)
  notifyButton.textContent = notifications() ? '关闭桌面提醒' : '开启桌面提醒'
}
notifyButton.onclick = async () => {
  const enable = !notifications() && await Notification.requestPermission() === 'granted'
  sessionStorage.setItem('serverNotify', enable ? '1' : '0')
  updateButton()
  if (!enable && Notification.permission === 'denied') notifyButton.textContent = '请在浏览器设置中允许通知'
}
updateButton()

let lastWarning = ''
function warning(message: string) {
  tab.toggleAttribute('data-alert', !!message)
  tab.setAttribute('aria-label', message ? '服务器监控，有预警' : '服务器监控')
  if (message === lastWarning) return
  byId('server-warnings').textContent = message
  lastWarning = message
  monitorTitle()
  if (message && notifications()) {
    try { new Notification('Hako · 服务器预警', { body: message, tag: 'server' }) } catch { /* Mobile browsers may only support in-page alerts. */ }
  }
}

let timer: number
let sequence = 0
let fetched = 0
async function poll() {
  clearTimeout(timer)
  const id = ++sequence
  if (dashboard.hidden) return
  try {
    const data = await api('/admin/monitor/live.json') as Live
    if (id !== sequence || dashboard.hidden) return
    if (!Number.isFinite(data.point.at) || Math.abs(Date.now() - data.point.at) > 45000) throw Error('stale')
    latest = data
    pane.removeAttribute('data-stale')
    byId('sample-time').textContent = '每 10 秒更新 · 北京时间 ' + time(data.point.at).slice(6)
    const warnings = data.events.filter(e => !e.end).map(e => data.rules[e.metric].label + '异常，自 ' + time(e.start) + ' 起')
    warning([...warnings, ...data.health.events.filter(e => !e.end).map(e => e.message)].join('；'))
    if (pane.hidden) return
    render(data)
    if (Date.now() - fetched >= 60000) {
      try {
        const points = await api('/admin/monitor/history.json') as Point[]
        if (id !== sequence || dashboard.hidden) return
        history = points
        fetched = Date.now()
        byId('history-error').textContent = ''
        draw()
      } catch {
        if (id === sequence) byId('history-error').textContent = '历史数据暂不可用，正在重试。'
      }
    }
  } catch {
    if (id !== sequence || dashboard.hidden) return
    pane.setAttribute('data-stale', '')
    byId('sample-time').textContent = latest ? '上次更新 · ' + time(latest.point.at) : '监控暂不可用'
    warning('无法取得最新采样，请检查采集器与连接。')
    byId('server-content').hidden = true
  } finally {
    if (id === sequence && !dashboard.hidden) timer = window.setTimeout(poll, pane.hidden ? 30000 : 10000)
  }
}

function hide() {
  pane.hidden = true
  tab.setAttribute('aria-pressed', 'false')
}
// The account poll also writes the page title while the monitor tab is active.
function monitorTitle() {
  const title = (lastWarning ? '⚠ ' : '') + '服务器监控 · Hako'
  if (!pane.hidden && !dashboard.hidden && document.title !== title) document.title = title
}
new MutationObserver(monitorTitle).observe(document.querySelector('title')!, { childList: true })
// Hide before the other tab's own click handler sets its title.
for (const section of ['account-tab', 'storage-tab']) byId(section).addEventListener('click', () => {
  hide()
  window.history.replaceState(null, '', section === 'storage-tab' ? '#storage' : '#account')
}, { capture: true })
tab.onclick = () => {
  showStorage(false)
  byId('account-pane').hidden = true
  byId('account-tab').setAttribute('aria-pressed', 'false')
  tab.setAttribute('aria-pressed', 'true')
  pane.hidden = false
  window.history.replaceState(null, '', '#server')
  monitorTitle()
  choose()
  poll()
}
function sessionChanged() {
  if (!dashboard.hidden) {
    if (location.hash === '#server') tab.click()
    else {
      if (location.hash === '#storage') byId('storage-tab').click()
      poll()
    }
    return
  }
  clearTimeout(timer)
  sequence++
  hide()
  warning('')
  history = []
  latest = undefined
  fetched = 0
  byId('server-content').hidden = true
  byId('sample-time').textContent = '正在读取…'
}
new MutationObserver(sessionChanged).observe(dashboard, { attributes: true, attributeFilter: ['hidden'] })
sessionChanged()
