import { randomUUID } from 'node:crypto'
import { collect, dateUTC, request } from './sources.js'
import { dedup, identifiers, level, localMatch, modelMatch } from './match.js'

export function localDay(now) {
  return dateUTC(new Date(+now - now.getTimezoneOffset() * 60000))
}
const pad = (x) => String(x).padStart(2, '0')
export function due(state, now) {
  return (
    state.settings.schedule &&
    state.projects.some((p) => p.enabled) &&
    state.lastDay !== localDay(now) &&
    pad(now.getHours()) + ':' + pad(now.getMinutes()) >= state.settings.time
  )
}
function errorLabel(err) {
  if (err.name === 'TimeoutError') return 'Timeout'
  if (err.message === 'Use ISSN') return err.message
  if (/^HTTP \d{3}$/.test(err.message)) return err.message
  return err instanceof SyntaxError ? 'Invalid response' : 'Connection / response error'
}
export async function scan(project, settings, seen = {}, deps = {}) {
  const now = deps.now || new Date()
  const from = dateUTC(new Date(+now - project.days * 86400000))
  const id = randomUUID(),
    created = now.toISOString()
  const papers = [],
    sources = []
  for (const [i, src] of project.sources.entries()) {
    const status = {
      type: src.type,
      value: src.type === 'rss' ? new URL(src.value).hostname : src.value,
      count: 0,
    }
    try {
      const batch = await (deps.collect || collect)(src, project.query, from, undefined, settings.openalexKey)
      status.count = batch.papers.length
      status.limited = batch.limited
      status.fallback = batch.fallback
      papers.push(...batch.papers.map((p) => ({ ...p, sources: [i] })))
    } catch (err) {
      status.error = errorLabel(err)
    }
    sources.push(status)
  }
  const nextSeen = Object.fromEntries(Object.entries(seen).filter(([, ts]) => ts > +now - 90 * 86400000))
  const distinct = dedup(papers)
  const fresh = distinct
    .filter((p) => !identifiers(p).some((k) => nextSeen[k]))
    .map((p) => ({ ...p, ...localMatch(project, p) }))
    .sort((a, b) => b.score - a.score)
  let modelCount = 0,
    aiError = ''
  const findings = []
  for (const p of fresh) {
    let retry = false
    if (settings.ai && modelCount < settings.budget) {
      if (!aiError) {
        try {
          Object.assign(p, await (deps.modelMatch || modelMatch)(project, p, settings))
          modelCount++
        } catch (e) {
          aiError = errorLabel(e)
        }
      }
      retry = !!aiError
    }
    if (!retry || p.score >= 25) for (const k of identifiers(p)) nextSeen[k] = +now
    if (p.score >= 25) findings.push({ ...p, level: level(p.score) })
  }
  findings.sort((a, b) => b.score - a.score)
  const report = {
    id,
    projectId: project.id,
    name: project.name,
    created,
    from,
    sources,
    count: distinct.length,
    fresh: fresh.length,
    modelCount,
    aiError,
    findings,
    partial: !!aiError || sources.some((s) => s.error || s.limited),
  }
  return { report, seen: nextSeen }
}
export function digest(reports, language) {
  const matches = reports.flatMap((r) => r.findings)
  const urgent = matches.filter((p) => p.score >= 60).length
  const partial = reports.some((r) => r.partial)
  const failed = reports.every((r) => r.sources.every((s) => s.error))
  const n = reports.reduce((s, r) => s + r.count, 0)
  if (language === 'zh') {
    if (failed) return '所有来源均未成功，暂时无法判断。请检查网络或来源配置。'
    const summary = matches.length
      ? `发现 ${matches.length} 条新线索，${urgent} 条需优先核对。`
      : '本次未发现新的相似工作。'
    return (partial ? '覆盖不完整 · ' : '') + `扫描 ${n} 条记录。` + summary
  }
  if (failed) return 'All sources failed. Check the connection and source settings.'
  return (
    (partial ? 'Partial coverage · ' : '') +
    `${n} scanned. ${matches.length} new matches, ${urgent} to review first.`
  )
}
export async function notify(settings, message, desktop, send = request) {
  const results = []
  const job = async (name, fn) => {
    try {
      await fn()
      results.push({ name })
    } catch (e) {
      results.push({ name, error: errorLabel(e) })
    }
  }
  if (settings.desktop && desktop) await job('Desktop', () => desktop(message))
  if (settings.ntfy)
    await job('ntfy', () =>
      send(settings.ntfy, {
        method: 'POST',
        headers: {
          Title: "Devil's Bell",
          ...(settings.ntfyToken ? { Authorization: 'Bearer ' + settings.ntfyToken } : {}),
        },
        body: message,
      }),
    )
  if (settings.bark)
    await job('Bark', () =>
      send(settings.bark.replace(/\/+$/, '') + '/Devils%20Bell/' + encodeURIComponent(message)),
    )
  if (settings.bot && settings.chat)
    await job('Telegram', () =>
      send('https://api.telegram.org/bot' + settings.bot + '/sendMessage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ chat_id: settings.chat, text: "Devil's Bell\n" + message }),
      }),
    )
  return results
}
