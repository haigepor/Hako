// The host supplies its session-aware request function and controls panel visibility.
export function mountStorage(api) {
  const $ = id => document.getElementById(id)
  const date = value => new Date(value).toLocaleString('zh-CN', {
    timeZone: 'Asia/Shanghai', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  })

  let storageData, storageTimer, sequence = 0
  const reasons = {
    recheck: '清理前复核失败', release: 'OSS 释放待确认', unavailable: 'R2 单份原件暂不可读',
    quota: '账号容量未知', capacity: '触及容量保护线', transfer: '传输失败', destination: '目标桶与记录不符',
    privacy: '未确认私有访问保护', integrity: '文件校验失败', cleanup: '测试文件清理失败', busy: '存储任务忙'
  }
  function bytes(value) {
    if (value === 0) return '0 B'
    const unit = Math.min(3, Math.floor(Math.log10(value) / 3))
    return Number((value / 1000 ** unit).toFixed(2)) + ' ' + ['B','KB','MB','GB'][unit]
  }
  function fields(id, pairs) {
    $(id).replaceChildren(...pairs.map(([name, value]) => {
      const row = document.createElement('div')
      const label = document.createElement('dt'), text = document.createElement('dd')
      label.textContent = name
      text.textContent = value
      row.append(label, text)
      return row
    }))
  }
  function drawStorage(data) {
    const { media: m, usage, budget, privacy, configured } = data
    $('storage-data').hidden = $('ranking').hidden = false
    $('r2-size').textContent = bytes(m.mirrored)
    $('r2-mode').textContent = !configured ? '尚未配置私有桶凭据' : !data.enabled ? '新增同步未启用' :
      privacy !== 'blocked' || !usage || usage.used >= budget.stop ? '等待保护检查通过' : '新增原件异步同步'
    fields('r2-metrics', [['已校验', m.verified + ' 个'], ['整桶用量', usage ? bytes(usage.own) : '未获取']])
    $('oss-size').textContent = bytes(m.retained + m.variants)
    $('oss-mode').textContent = data.oss ? '直传已启用 · 照片 ' + m.photos + ' 张 · 视频 ' + m.videos + ' 段' : '未启用 OSS 直传'
    fields('oss-metrics', [['仍保留的原件', bytes(m.retained)], ['预览图、播放文件及缩略图', bytes(m.variants)],
      ['已释放原件 · ' + m.released + ' 个', bytes(m.saved)]])
    $('capacity').textContent = (usage ? '账号估算 ' + bytes(usage.used) + ' / 10 GB · 其他桶 ' + bytes(usage.other) + ' · ' + date(usage.at) :
      data.analytics ? '尚未取得账号用量' : '需配置只读统计权限才能获取账号用量') + '。8 GB 预警，9 GB 暂停写入。'
    $('bar').hidden = !usage
    if (usage) {
      $('bar').max = budget.total
      $('bar').value = usage.used
      $('bar').dataset.tone = usage.used >= budget.stop ? 'bad' : usage.used >= budget.warn ? 'warn' : 'ok'
    }
    const safe = privacy === 'blocked'
    $('protection').dataset.tone = privacy === 'unsafe' ? 'bad' : safe ? 'ok' : 'warn'
    $('protection').textContent = privacy === 'unsafe' ? '私有路径未返回 403，已阻止同步。请先限制域名访问。' :
      privacy === 'public_unavailable' ? '公开测试文件未能正确读回。请检查域名绑定，原件同步已阻止。' :
      privacy === 'cleanup' ? '测试文件清理失败。请检查删除权限，原件同步已阻止。' :
      safe ? '公开测试文件读取成功，私有测试文件拒绝匿名读取 · ' + date(data.checked) + (data.confirmed ? '' : '。仍需运维确认所有公开入口。') :
      '尚未验证私有目录的访问限制。检查会写入并删除随机测试对象，不读取用户文件。'
    $('inspect').disabled = !configured
    $('tier-policy').textContent = data.tiered ?
      '仅新增日常媒体参与分层。R2 校验满 7 天且复核通过后，释放 OSS 原件。历史文件不变。' :
      '自动释放已暂停。新上传的原件保留在 OSS。'
    fields('sync-metrics', [['待同步', m.queued], ['失败待重试', m.failed],
      ['待释放 · ' + m.protected + ' 个', bytes(m.protected_bytes)],
      ...(m.next_release && data.tiered ? [['最早到期', date(m.next_release)]] : []),
      ...(m.unavailable ? [['原件读取异常', m.unavailable + ' 个']] : []),
      ['本次服务启动后读取回退', data.fallbacks + ' 次'], ...(data.copying ? [['传输中', bytes(data.copying)]] : [])])
    $('sync-list').dataset.tone = m.unavailable ? 'bad' : 'warn'
    $('sync-list').textContent = data.failures.map(f => reasons[f.failure] + ' ' + f.count + ' 个').join(' · ') +
      (m.retry && data.enabled ? ' · 最早重试 ' + date(m.retry) : '')
    $('retry').hidden = !m.failed || !data.enabled
    const waiting = data.nextProbe > Date.now()
    $('probe-r2').disabled = !configured || !data.analytics || data.running || waiting
    $('probe-oss').disabled = !data.oss || data.running || waiting
    const results = Object.values(data.probes).map(({ provider, result, size, error }) => {
      const speed = ms => (size * 1000 / Math.max(ms,1)).toFixed(2)
      return provider.toUpperCase() + ' ' + size + ' MiB · ' + (error ? reasons[error] : !result ? '测速中…' :
        '上传 ' + speed(result.uploadMs) + ' / 下载 ' + speed(result.downloadMs) + ' MiB/s · 已校验')
    })
    $('bench').textContent = results.join('；') || '暂无测速记录'
    if (waiting && !data.running) $('bench').textContent += '。下次可测 ' + date(data.nextProbe)
    for (const kind of ['user', 'space']) {
      const list = data.groups.filter(g => g.kind === kind).map(g => ['…' + g.label + ' · ' + g.files + ' 个', bytes(g.bytes)])
      fields(kind + '-rank', list.length ? list : [['暂无日常媒体', '—']])
    }
  }
  async function loadStorage(path = '') {
    clearTimeout(storageTimer)
    const current = ++sequence
    const info = $('storage-info')
    info.textContent = path ? '正在处理…' : '正在读取统计…'
    for (const button of $('storage').querySelectorAll('button')) button.disabled = true
    try {
      const result = path ? await api('/admin/storage/' + path, 'POST') : null
      const data = path === 'inspect' ? result : await api('/admin/storage')
      if (current !== sequence) return
      storageData = data
      info.textContent = path === 'retry' ? '已重新排队 ' + result.count + ' 个任务' : '按已处理的日常照片和视频统计 · ' + date(Date.now())
      if (data.running) storageTimer = setTimeout(() => loadStorage(), 2500)
      else if (data.nextProbe > Date.now()) storageTimer = setTimeout(() => loadStorage(), data.nextProbe - Date.now() + 200)
    } catch (err) {
      if (current === sequence) info.textContent = err.message
    } finally {
      if (current === sequence) {
        for (const button of $('storage').querySelectorAll('button')) button.disabled = false
        if (storageData) drawStorage(storageData)
      }
    }
  }

  $('storage-refresh').onclick = () => loadStorage()
  $('inspect').onclick = () => loadStorage('inspect')
  $('retry').onclick = () => loadStorage('retry')
  for (const provider of ['r2', 'oss']) {
    $('probe-' + provider).onclick = () => loadStorage('probe?provider=' + provider + '&size=' + $('probe-size').value)
  }

  return function showStorage(show) {
    clearTimeout(storageTimer)
    sequence++
    $('storage').hidden = !show
    if (show) return loadStorage()
    storageData = null
    $('storage-data').hidden = $('ranking').hidden = true
  }
}
