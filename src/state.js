import { randomUUID } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync, renameSync } from 'node:fs'
import { join } from 'node:path'
import { types, safeLink } from './sources.js'

export const initial = () => ({
  settings: {
    time: '09:00',
    schedule: true,
    language: 'zh',
    desktop: true,
    startup: false,
    ntfy: '',
    ntfyToken: '',
    bark: '',
    bot: '',
    chat: '',
    openalexKey: '',
    ai: false,
    baseUrl: 'http://127.0.0.1:11434/v1',
    model: '',
    apiKey: '',
    budget: 5,
  },
  projects: [],
  reports: [],
  lastDay: '',
  seen: {},
  delivery: [],
})
export function openStore(dir) {
  mkdirSync(dir, { recursive: true, mode: 0o700 })
  const path = join(dir, 'watch.json')
  let value,
    version = randomUUID()
  try {
    value = JSON.parse(readFileSync(path, 'utf8'))
  } catch (err) {
    if (err.code !== 'ENOENT') throw err
    value = initial()
  }
  return {
    get: () => value,
    version: () => version,
    set(next) {
      writeFileSync(path + '.tmp', JSON.stringify(next), { mode: 0o600 })
      renameSync(path + '.tmp', path)
      value = next
      version = randomUUID()
    },
  }
}
export class Invalid extends Error {}
function check(cond, msg) {
  if (!cond) throw new Invalid(msg)
}
const field = (s, limit = 300) =>
  String(s ?? '')
    .trim()
    .slice(0, limit)
function web(value) {
  check(safeLink(value), 'Invalid URL')
  const url = new URL(value)
  check(
    url.protocol === 'https:' || ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname),
    'Use HTTPS or loopback',
  )
  return value
}
export function project(input, existing) {
  const name = field(input.name, 90),
    query = field(input.query, 200),
    description = field(input.description, 8000)
  check(name && query, 'Name & public search phrase required')
  const days = Number(input.days)
  check(Number.isInteger(days) && days >= 1 && days <= 31, 'Invalid lookback')
  check(
    Array.isArray(input.sources) && input.sources.length > 0 && input.sources.length <= 16,
    'Select 1–16 sources',
  )
  const sources = input.sources.map(({ type, value }) => {
    check(types.includes(type), 'Unknown source')
    value = field(value, 1500)
    if (type === 'rss') web(value)
    else if (type === 'journal') check(value, 'Journal name / ISSN required')
    else if (type === 'arxiv') check(/^[\w.-]*$/.test(value), 'Invalid category')
    else value = ''
    return { type, value }
  })
  return {
    id: existing?.id || randomUUID(),
    name,
    query,
    description,
    days,
    enabled: input.enabled !== false,
    sources,
  }
}
export const secrets = ['apiKey', 'ntfy', 'ntfyToken', 'bark', 'bot', 'chat', 'openalexKey']
export function settings(input, previous) {
  const s = { ...previous }
  for (const [k, v] of Object.entries(s)) {
    if (!(k in input)) continue
    if (typeof v === 'boolean') s[k] = input[k] === true
    else if (typeof v === 'number') s[k] = Number(input[k])
    else s[k] = field(input[k], 1500)
  }
  check(/^([01]\d|2[0-3]):[0-5]\d$/.test(s.time), 'Invalid time')
  check(['zh', 'en'].includes(s.language), 'Language')
  check(Number.isInteger(s.budget) && s.budget >= 1 && s.budget <= 30, 'Budget 1–30')
  for (const [endpoint, secret] of [
    ['baseUrl', 'apiKey'],
    ['ntfy', 'ntfyToken'],
  ]) {
    if (s[endpoint]) web(s[endpoint])
    if (s[endpoint] !== previous[endpoint] && !input[secret]) s[secret] = ''
  }
  if (s.bark) web(s.bark)
  if (s.ai) check(s.baseUrl && s.model, 'Model & base URL required')
  check(!!s.bot === !!s.chat, 'Telegram requires both fields')
  if (s.bot) check(/^\d+:[\w-]+$/.test(s.bot), 'Invalid Telegram token')
  return s
}
export function overview(state) {
  const { seen, settings, reports, ...data } = state
  const safe = { ...settings }
  for (const key of secrets) safe[key] = !!settings[key]
  return {
    ...data,
    settings: safe,
    reports: reports.map(({ findings, ...r }) => ({
      ...r,
      findings: findings.map(({ abstract, authors, hits, overlap, difference, ...p }) => p),
    })),
  }
}
