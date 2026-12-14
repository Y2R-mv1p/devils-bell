import { editor, preferences, readProject, readSettings } from './forms.js'
import {
  esc,
  icon,
  btn,
  t,
  language,
  sourceName,
  sourceTitle,
  sourceSets,
  levelName,
  date,
  field,
} from './ui.js'
const $ = (s) => document.querySelector(s)
const root = $('#app'),
  dialog = $('#dialog')
let state,
  page = 'home',
  toastTimer,
  activeReport,
  filter = 'all',
  keyword = '',
  busy = false
const sections = () => [
  ['home', 'LayoutDashboard', t('监测概览', 'Overview')],
  ['projects', 'Folders', t('研究项目', 'Projects')],
  ['alerts', 'BellRing', t('竞品预警', 'Matches')],
  ['reports', 'History', t('历史日报', 'Reports')],
  ['sources', 'Radio', t('监测来源', 'Sources')],
  ['model', 'Cpu', t('模型配置', 'Models')],
  ['settings', 'Settings', t('提醒设置', 'Notifications')],
]
function toast(str) {
  $('#toast').textContent = str
  $('#toast').hidden = false
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => ($('#toast').hidden = true), 5000)
}
async function api(route = 'state', data = {}) {
  const r = await fetch('/api/' + route, {
    method: 'POST',
    headers: { 'X-Bell': '1', 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  })
  const result = await r.json()
  if (result.error) throw Error(result.error)
  return result
}
function modal(content) {
  dialog.innerHTML = content
  if (!dialog.open) dialog.showModal()
  dialog.scrollTop = 0
}
const top = (title, sub = '') =>
  `<div class="row"><div><h2>${title}</h2>${sub ? `<p>${sub}</p>` : ''}</div>${btn('close', '', 'X', 'square')}</div>`
function navigate(p) {
  page = p
  filter = 'all'
  keyword = ''
  dialog.close()
  render()
  window.scrollTo(0, 0)
}
const pill = (name, style = '') => `<span class="pill ${style}">${name}</span>`
const empty = (msg, ico = 'Inbox') => `<div class="empty">${icon(ico)}<p>${msg}</p></div>`
const active = () => state.projects.filter((x) => x.enabled)
function nextTime() {
  return state.settings.schedule ? state.settings.time : t('已暂停', 'Paused')
}
function render() {
  language(state.settings.language)
  const items = sections()
  const title = items.find((x) => x[0] === page)[2]
  const n = state.reports.flatMap((r) => r.findings).filter((p) => p.score >= 60).length
  const nav = items
    .map(
      ([id, i, label], idx) =>
        `${idx === 4 ? '<div class="divider"></div>' : ''}<button data-action="page" data-value="${id}" class="nav ${page === id ? 'selected' : ''}">${icon(i)}${label}${id === 'alerts' && n ? pill(n, 'high') : ''}</button>`,
    )
    .join('')
  const header = `<div class="headline"><h1>${title}</h1><div class="actions">
    <button data-action="lang" class="lang">${icon('Languages')}${t('EN', '中文')}</button>
    ${state.projects.length ? btn('run', state.running ? t('监测中…', 'Scanning…') : t('立即监测', 'Scan now'), 'ScanLine', 'primary', '', !active().length || state.running) : btn('new', t('新建项目', 'New project'), 'Plus', 'primary')}
    </div></div>`
  const delivery = state.delivery?.filter((x) => x.error)
  let banner = state.running
    ? `<div class="notice">${icon('RefreshCw', 'spin')} ${t('正在检索与比对', 'Scanning')} · ${state.running.current} / ${state.running.total}</div>`
    : ''
  if (state.failure)
    banner += `<div class="notice warn">${t('监测未完成，请检查本地存储并重试。', 'Scan failed. Check local storage and retry.')}</div>`
  if (delivery?.length)
    banner += `<div class="notice warn">${t('未能推送', 'Delivery failed')} · ${esc(delivery.map((d) => d.name + ' ' + d.error).join(', '))}</div>`
  root.innerHTML = `<aside><div class="brand"><img src="/bell.svg" alt="">Devil’s Bell</div>
  <nav>${nav}</nav><footer><span class="status"><i></i>${t('本地服务在线', 'Service online')}</span><small>v0.1.0 &nbsp;·&nbsp; ${esc(state.zone)}</small></footer></aside>
  <main>${header}${banner}${content()}</main>`
}
function content() {
  switch (page) {
    case 'projects':
      return (
        `<div class="row"><h2>${state.projects.length} ${t('个研究项目', 'projects')}</h2>${btn('new', t('新建项目', 'New project'), 'Plus')}</div>` +
        (state.projects.map(projectCard).join('') ||
          empty(t('添加研究方向，独立选择每个项目的来源。', 'Add a project with its own sources.'))) +
        presets()
      )
    case 'sources':
      return (
        `<p>${t('每个项目使用独立的检索词和来源。编辑项目即可调整。', 'Each project has its own sources and search phrase.')}</p>` +
        state.projects
          .map(
            (
              p,
            ) => `<div class="panel"><div class="row"><h3>${esc(p.name)}</h3>${btn('edit', t('编辑来源', 'Edit sources'), 'Pencil', 'quiet', p.id)}</div>
        ${p.sources.map((s) => `<div class="source-row">${icon('Radio')} ${esc(sourceTitle(s))}</div>`).join('')}</div>`,
          )
          .join('') +
        presets()
      )
    case 'alerts':
      return alerts()
    case 'reports':
      return (
        `<div class="row"><h2>${t('最近 100 份项目报告', 'Last 100 project reports')}</h2>${btn('demo', t('示例日报', 'Sample report'), 'BookOpen', 'quiet')}</div>` +
        (state.reports
          .map(
            (
              r,
            ) => `<button class="report-row" data-action="report" data-value="${r.id}"><span class="box">${icon('FileText')}</span><div class="grow"><h3>${esc(r.name)}</h3><p>${date(r.created)} · ${r.scheduled ? t('定时', 'Scheduled') : t('手动', 'Manual')}</p></div>
        ${r.partial ? pill(t('覆盖不完整', 'Partial'), 'medium') : ''} <span>${r.findings.length} ${t('条线索', 'matches')}</span>${icon('ChevronRight')}</button>`,
          )
          .join('') ||
          empty(t('首次监测后，日报会出现在这里。', 'Reports appear here after your first scan.')))
      )
    case 'settings':
    case 'model':
      return preferences(state, page)
    default:
      return overview()
  }
}
function projectCard(p) {
  const r = state.reports.find((r) => r.projectId === p.id)
  return `<article class="panel"><div class="row"><h2>${esc(p.name)}</h2>${pill(p.enabled ? t('已启用', 'Enabled') : t('已暂停', 'Paused'), p.enabled ? 'ok' : '')}</div>
    <p>${esc(p.query)} · ${p.days} ${t('天', 'days')}</p>
    <div class="chips">${p.sources.map((s) => pill(esc(sourceTitle(s)))).join('')}</div>
    <div class="row wrap"><small>${r ? date(r.created) : t('尚未监测', 'No scans yet')}</small><div class="actions wrap">
    ${btn('delete', t('删除', 'Delete'), 'Trash2', 'quiet', p.id)}
    ${btn('toggle', p.enabled ? t('暂停', 'Pause') : t('启用', 'Enable'), p.enabled ? 'Pause' : 'Play', 'quiet', p.id)}
    ${btn('edit', t('编辑', 'Edit'), 'Pencil', '', p.id)}
    ${btn('run', t('监测', 'Scan'), 'ScanLine', '', p.id, !!state.running)}</div></div></article>`
}
function presets() {
  return `<div class="row section"><h2>${t('从监测来源开始', 'Start with a source')}</h2><small>${t('可多选，也可随时更改', 'Mix and change sources anytime')}</small></div>
    <div class="grid">${sourceSets()
      .map(
        ([id, i, hint, txt]) =>
          `<button class="preset ${id}" data-action="preset" data-value="${id}"><span class="box">${icon(i)}</span><div class="grow"><h3>${hint}</h3><p>${txt}</p></div>${icon('ArrowUpRight')}</button>`,
      )
      .join('')}</div>`
}
function overview() {
  const rs = state.reports.filter((r) => r.batch === state.reports[0]?.batch)
  const findings = rs.flatMap((r) => r.findings)
  const partial = rs.some((r) => r.partial),
    failed = rs.length && rs.every((r) => r.sources.every((s) => s.error))
  const total = rs.reduce((s, r) => s + r.count, 0)
  const important = findings.filter((p) => p.score >= 60).length
  const title = !rs.length
    ? state.projects.length
      ? t('准备好首次监测了', 'Ready for your first scan')
      : t('让新论文主动找你', 'Meet your research radar')
    : failed
      ? t('本次检索未成功', 'Scan unsuccessful')
      : findings.length
        ? t(`发现 ${findings.length} 条新线索`, `${findings.length} new matches`)
        : partial
          ? t('本次覆盖不完整', 'Partial coverage')
          : t('未发现新的相似工作', 'No new matches')
  const caption = rs.length
    ? `${date(rs[0].created)} · ${rs.length} ${t('个项目', 'projects')} · ${total} ${t('条记录', 'records')}`
    : t(
        '设定研究方向与关注来源，每天定时接收相似研究提醒。',
        'Track a research question and receive a daily digest of similar work.',
      )
  const hero = `<section class="hero"><div class="meta"><i></i> ${rs.length ? t('最近一次监测', 'LATEST SCAN') : 'DEVIL’S BELL &nbsp; / &nbsp; ' + t('恶魔之铃', 'RESEARCH WATCH')}</div>
    <h2>${title}</h2><p>${caption}</p><div class="actions">
    ${
      rs.length
        ? btn(
            rs.length > 1 ? 'batch' : 'report',
            t('查看日报', 'View report'),
            'FileText',
            'primary',
            rs[0].id,
          )
        : state.projects.length
          ? btn(
              'run',
              t('开始监测', 'Scan now'),
              'ScanLine',
              'primary',
              '',
              !active().length || state.running,
            )
          : btn('new', t('创建第一个项目', 'Create a project'), 'Plus', 'primary')
    }
    ${rs.length ? btn('page', t('全部预警', 'All matches'), 'ArrowRight', 'glass', 'alerts') : btn('demo', t('查看示例日报', 'Sample report'), 'BookOpen', 'glass')}
    </div></section>`
  const info = rs.length
    ? [
        [t('扫描记录', 'Scanned'), total, 'Layers3', 'reports'],
        [t('新增线索', 'New matches'), findings.length, 'ScanSearch', 'alerts'],
        [t('优先核对', 'Priority'), important, 'TriangleAlert', 'alerts'],
      ]
    : [
        [t('每日提醒', 'Daily digest'), nextTime(), 'Clock3', 'settings'],
        [
          t('比对方式', 'Analysis'),
          state.settings.ai ? t('模型辅助', 'AI-assisted') : t('本地匹配', 'Local'),
          'Cpu',
          'model',
        ],
        [t('推送渠道', 'Delivery'), channels(), 'BellRing', 'settings'],
      ]
  return (
    hero +
    `<div class="strip">${info.map(([label, v, i, id]) => `<button data-action="page" data-value="${id}">${icon(i)}<div><small>${label}</small><strong>${v}</strong></div>${icon('ChevronRight')}</button>`).join('')}</div>` +
    (!state.projects.length
      ? presets()
      : `<div class="row section"><h2>${t('监测中的项目', 'Project watchlist')}</h2>${btn('page', t('管理项目', 'Manage'), 'ArrowRight', 'quiet', 'projects')}</div>` +
        state.projects
          .map((p) => {
            const r = state.reports.find((r) => r.projectId === p.id)
            return `<button class="report-row" data-action="${r ? 'report' : 'edit'}" data-value="${r?.id || p.id}"><span class="box">${icon('Radar')}</span>
      <div class="grow"><h3>${esc(p.name)}</h3><p>${p.sources.length} ${t('个来源', 'sources')} · ${p.enabled ? nextTime() : t('已暂停', 'Paused')}</p></div>
      ${r?.partial ? pill(t('覆盖不完整', 'Partial'), 'medium') : ''}${r ? pill(r.findings.length + t(' 条线索', ' matches')) : pill(t('尚未监测', 'Not scanned'))}${icon('ChevronRight')}</button>`
          })
          .join(''))
  )
}
function channels() {
  const s = state.settings
  return (
    [s.desktop && t('桌面', 'Desktop'), s.ntfy && 'ntfy', s.bark && 'Bark', s.bot && 'Telegram']
      .filter(Boolean)
      .join(' + ') || t('未开启', 'Off')
  )
}

function alerts() {
  return `<div class="toolbar">${field('search', '', keyword, t('检索论文或项目…', 'Find paper or project…'))}
    <select aria-label="Filter" name="filter">${['all', 'high', 'medium', 'low'].map((l) => `<option value="${l}" ${filter === l ? 'selected' : ''}>${levelName(l) || t('全部等级', 'All levels')}</option>`).join('')}</select></div>
    <div id="matches">${matches()}</div>`
}
function matches() {
  return (
    state.reports
      .map((r) =>
        r.findings
          .map((p, i) => {
            if (
              (filter !== 'all' && p.level !== filter) ||
              !(r.name + ' ' + p.venue + ' ' + p.title).toLowerCase().includes(keyword.toLowerCase())
            )
              return ''
            return `<button class="report-row" data-action="report" data-value="${r.id}/${i}">
    ${pill(levelName(p.level) + ' · ' + p.score, p.level)}<div class="grow"><h3>${esc(p.title)}</h3>
    <p>${esc(r.name)} · ${esc(p.venue)} · ${date(r.created)}</p></div>${icon('ChevronRight')}</button>`
          })
          .join(''),
      )
      .join('') || empty(t('没有匹配的预警记录', 'No matching alerts'))
  )
}
function sample() {
  const term = t('单细胞成像', 'Single-cell imaging')
  return {
    demo: true,
    name: term,
    created: new Date().toISOString(),
    count: 86,
    fresh: 31,
    modelCount: 1,
    sources: [
      { type: 'journal', value: 'Nature Methods', count: 12 },
      { type: 'pubmed', count: 74 },
    ],
    findings: [
      {
        title: 'Adaptive illumination for low-light single-cell microscopy',
        level: 'medium',
        score: 76,
        venue: t('虚构论文，仅供预览', 'Fictional paper for preview'),
        engine: 'AI',
        overlap: t(
          '两项研究都通过自适应照明降低活细胞成像的光损伤。',
          'Both approaches adapt illumination to reduce photodamage.',
        ),
        difference: t(
          '该方法依赖额外传感器，你的方案从已有图像估计光照。',
          'The paper uses a separate sensor. Your approach relies on existing images.',
        ),
        abstract:
          'We explore an adaptive light controller for single-cell microscopy using an auxiliary sensor.',
      },
    ],
  }
}
function showReport(r, focus = 0) {
  activeReport = r
  const title = r.demo
    ? t('示例日报 · 虚构数据', 'Sample report · fictional data')
    : t('监测日报', 'Scan report')
  const failed = r.sources.every((s) => s.error)
  modal(
    top(title, esc(r.name) + ' · ' + date(r.created)) +
      `<div class="numbers">${[
        [r.count, t('去重后', 'Unique')],
        [r.fresh, t('首次发现', 'New')],
        [r.modelCount, t('AI 复核', 'AI reviews')],
        [r.findings.length, t('线索', 'Matches')],
      ]
        .map(([n, l]) => `<div><b>${n}</b><small>${l}</small></div>`)
        .join('')}</div>
    ${r.partial ? `<div class="notice warn">${icon('TriangleAlert')}${failed ? t('全部来源失败，无法判断。', 'All sources failed.') : t('覆盖不完整，请核对以下来源。', 'Partial coverage. Check sources below.')}</div>` : ''}
    <h3>${t('检索来源', 'Sources')} ${r.from ? ' · ' + r.from + ' UTC →' : ''}</h3>
    ${r.sources
      .map(
        (
          s,
        ) => `<div class="source-row">${icon(s.error ? 'CircleAlert' : 'CircleCheck', s.error ? 'warn' : 'ok')}<span class="grow">${esc(sourceTitle(s))}</span>
      ${s.fallback ? pill(t('备用分类 RSS', 'Category RSS'), 'medium') : s.limited ? pill(t('结果有截断', 'Limited'), 'medium') : ''}
      ${s.error ? pill(esc(s.error), 'high') : s.count}</div>`,
      )
      .join('')}
    ${r.aiError ? `<p class="warn">${t('AI 复核中断，剩余使用本地比对', 'AI interrupted. Used local matching')} · ${esc(r.aiError)}</p>` : ''}
    <div class="row section"><h3>${t('相似工作', 'Matches')}</h3>${r.demo ? '' : btn('export', t('导出 JSON', 'Export JSON'), 'Download', 'quiet')}</div>
    <small>${t('分数仅用于排序，不能证明创新性。请阅读原文判断。', 'Scores are ranking hints only. Check the original work.')}</small>
    ${
      r.findings
        .map(
          (
            p,
            i,
          ) => `<details id="paper-${i}" ${i === focus ? 'open' : ''}><summary>${pill(levelName(p.level) + ' · ' + p.score, p.level)}
      <strong>${esc(p.title)}</strong>${icon('ChevronDown')}</summary><div class="evidence">
      <p>${esc([p.venue, p.date, p.authors].filter(Boolean).join(' · '))}</p>
      ${p.sources ? `<div class="chips">${p.sources.map((i) => pill(esc(sourceTitle(r.sources[i])))).join('')}</div>` : ''}
      ${
        p.engine === 'AI'
          ? `<h4>${t('AI 判断的重合点', 'AI · overlap')}</h4><p>${esc(p.overlap)}</p><h4>${t('差异与证据缺口', 'Differences or gaps')}</h4><p>${esc(p.difference)}</p>`
          : `<h4>${t('本地命中词', 'Local term matches')}</h4><p>${esc(p.hits.join(' · '))}</p>`
      }
      <h4>${t('摘要或简介', 'Abstract or description')}</h4><p>${esc(p.abstract) || t('来源未提供摘要', 'No abstract supplied')}</p>
      ${p.url ? `<a href="${esc(p.url)}" rel="noopener noreferrer" target="_blank">${t('阅读原文', 'Open source')} ${icon('ExternalLink')}</a>` : ''}
      </div></details>`,
        )
        .join('') || (failed ? '' : empty(t('本次未发现新的相似工作。', 'No new matches.'), 'ScanSearch'))
    }`,
  )
  if (focus > 0) $('#paper-' + focus)?.scrollIntoView()
}
function extra() {
  for (const el of dialog.querySelectorAll('[data-extra]'))
    el.hidden = !$('#project').elements[el.dataset.extra].checked
}
function browserNotice(message) {
  if (
    state.native ||
    !state.settings.desktop ||
    !('Notification' in window) ||
    Notification.permission !== 'granted'
  )
    return
  try {
    new Notification('Devil’s Bell', { body: message, icon: '/bell.svg', tag: 'bell' })
  } catch {}
}
async function action(a, v) {
  const p = state.projects.find((p) => p.id === v)
  if (a === 'page') return navigate(v)
  if (a === 'close') return dialog.close()
  if (a === 'lang') {
    state = await api('settings', { language: t('en', 'zh') })
    return render()
  }
  if (['edit', 'new', 'preset'].includes(a)) {
    modal(editor(p, a === 'preset' ? v : '', state.settings.ai))
    return extra()
  }
  if (a === 'demo') return showReport(sample())
  if (a === 'batch') {
    const batch = state.reports.filter((r) => r.batch === state.reports[0]?.batch)
    return modal(
      top(t('本次监测', 'Latest scan'), date(batch[0].created)) +
        batch
          .map(
            (r) =>
              `<button class="report-row" data-action="report" data-value="${r.id}"><div class="grow">${esc(r.name)}</div>
      ${r.partial ? pill(t('覆盖不完整', 'Partial'), 'medium') : ''}${pill(r.findings.length + t(' 条线索', ' matches'))}${icon('ChevronRight')}</button>`,
          )
          .join(''),
    )
  }
  if (a === 'report') {
    const [id, n] = v.split('/')
    return showReport(await api('report', { id }), Number(n || 0))
  }
  if (a === 'export') {
    const link = document.createElement('a')
    link.href = URL.createObjectURL(
      new Blob([JSON.stringify(activeReport, null, 2)], { type: 'application/json' }),
    )
    link.download = 'devils-bell-' + activeReport.created.slice(0, 10) + '.json'
    link.click()
    setTimeout(() => URL.revokeObjectURL(link.href), 2000)
    return
  }
  if (a === 'delete') {
    if (!confirm(t('同时删除此项目的日报与去重记录？', 'Delete this project and its history?'))) return
    state = await api('delete', { id: v })
  }
  if (a === 'toggle') state = await api('project', { ...p, enabled: !p.enabled })
  if (a === 'run') {
    state = await api('run', { id: v })
    page = 'home'
  }
  if (a === 'test') {
    let web = ''
    if (!state.native && state.settings.desktop) {
      const allowed = 'Notification' in window && (await Notification.requestPermission()) === 'granted'
      if (allowed) browserNotice(t('测试通知', 'Test notification'))
      web = allowed
        ? t('浏览器已请求通知', 'Browser notified')
        : t('浏览器通知不可用', 'Browser notification unavailable')
    }
    const result = await api('test')
    return toast(
      [web, ...result.delivery.map((d) => d.name + ' · ' + (d.error || t('已提交', 'Submitted')))]
        .filter(Boolean)
        .join(' / ') || t('请先启用通知并保存', 'Enable and save a channel first'),
    )
  }
  render()
}
async function safe(fn) {
  if (busy) return
  busy = true
  try {
    await fn()
  } catch (e) {
    if (dialog.open) {
      dialog.querySelector('.form-error')?.remove()
      const el = document.createElement('p')
      el.className = 'warn form-error'
      el.textContent = e.message
      dialog.append(el)
      el.scrollIntoView()
    } else toast(e.message)
  } finally {
    busy = false
  }
}
document.addEventListener('click', (e) => {
  const b = e.target.closest('button[data-action]')
  if (b) void safe(() => action(b.dataset.action, b.dataset.value))
})
document.addEventListener('input', (e) => {
  if (e.target.name === 'search' || e.target.name === 'filter') {
    if (e.target.name === 'search') keyword = e.target.value
    else filter = e.target.value
    $('#matches').innerHTML = matches()
  }
  if (e.target.closest('#project')) extra()
})
document.addEventListener('submit', (e) => {
  e.preventDefault()
  void safe(async () => {
    if (e.target.id === 'project') {
      const scan = e.submitter?.value === 'scan'
      state = await api('project', readProject(e.target, scan))
      navigate(scan ? 'home' : 'projects')
    } else {
      state = await api('settings', readSettings(e.target))
      toast(t('设置已保存', 'Settings saved'))
      render()
    }
  })
})
async function poll() {
  try {
    if (busy) return
    const previous = state?.version
    const next = await api('state', { version: previous })
    if (busy || next.unchanged || state?.version !== previous) return
    const fresh = state && next.reports[0] && !state.reports.some((r) => r.id === next.reports[0].id)
    const first = !state
    state = next
    if (first || !['model', 'settings'].includes(page)) render()
    if (fresh && next.reports[0]) {
      const rs = next.reports.filter((r) => r.batch === next.reports[0].batch)
      const count = rs.flatMap((r) => r.findings).length
      const msg = rs.every((r) => r.sources.every((s) => s.error))
        ? t('全部来源失败，无法判断。', 'All sources failed.')
        : (rs.some((r) => r.partial) ? t('覆盖不完整 · ', 'Partial coverage · ') : '') +
          t(`新增 ${count} 条线索`, `${count} new matches`)
      toast(msg)
      browserNotice(msg)
    }
  } catch {
    toast(t('本地服务连接失败，正在重试…', 'Reconnecting to service…'))
  } finally {
    setTimeout(poll, state?.running ? 900 : 3000)
  }
}
void poll()
