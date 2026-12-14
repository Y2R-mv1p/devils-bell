import { createServer } from 'node:http'
import { homedir } from 'node:os'
import { join, extname } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { readFile } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import { openStore, project, settings, Invalid, overview } from './src/state.js'
import { scan, due, localDay, digest, notify } from './src/monitor.js'

const dir = fileURLToPath(new URL('./public/', import.meta.url))
const mime = {
  '.html': 'text/html',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
}
async function body(req) {
  let size = 0
  const data = []
  for await (const chunk of req) {
    size += chunk.length
    if (size > 120000) throw new Invalid('Too large')
    data.push(chunk)
  }
  try {
    return JSON.parse(Buffer.concat(data).toString())
  } catch {
    throw new Invalid('Invalid data')
  }
}
export async function start({
  port = 4317,
  host = '127.0.0.1',
  dataDir = process.env.BELL_DATA || join(homedir(), '.devils-bell'),
  desktop,
  startup,
  dependencies = {},
  auto = true,
} = {}) {
  const store = openStore(dataDir)
  let running = null,
    failure = false
  const zone = Intl.DateTimeFormat().resolvedOptions().timeZone
  const version = () => [store.version(), running?.current || 0, failure].join(':')
  const view = () => ({
    ...overview(store.get()),
    version: version(),
    running,
    failure,
    zone,
    native: !!desktop,
    canStartup: !!startup,
  })
  async function run(list, scheduled = false) {
    if (running || !list.length) throw new Invalid('No available project')
    const state = store.get(),
      day = localDay(new Date()),
      seen = { ...state.seen },
      reports = [],
      batch = randomUUID()
    const { settings: s } = state
    running = { total: list.length, current: 0 }
    failure = false
    try {
      for (const item of list) {
        running.current++
        const result = await scan(item, s, seen[item.id], dependencies)
        seen[item.id] = result.seen
        reports.push({ ...result.report, batch, scheduled })
      }
      const message = digest(reports, s.language)
      store.set({
        ...state,
        seen,
        lastDay: scheduled ? day : state.lastDay,
        reports: [...reports, ...state.reports].slice(0, 100),
        delivery: [],
      })
      const delivery = await notify(s, message, desktop, dependencies.send)
      store.set({ ...store.get(), delivery })
    } catch {
      failure = true
    } finally {
      running = null
    }
  }
  function tick() {
    const state = store.get()
    if (!running && due(state, new Date()))
      void run(
        state.projects.filter((p) => p.enabled),
        true,
      )
  }
  async function api(route, input) {
    const state = store.get()
    if (route === 'state') return input.version === version() ? { unchanged: true } : view()
    if (route === 'report')
      return state.reports.find((r) => r.id === input.id) || { error: 'Report unavailable' }
    if (running) throw new Invalid('Scan in progress')
    const old = state.projects.find((p) => p.id === input.id)
    if (route === 'settings') {
      const next = settings(input, state.settings)
      if (startup && next.startup !== state.settings.startup) startup(next.startup)
      store.set({ ...state, settings: next })
    } else if (route === 'project') {
      if (input.id && !old) throw new Invalid('Invalid project')
      const p = project(input, old)
      const projects = old ? state.projects.map((x) => (x.id === p.id ? p : x)) : [...state.projects, p]
      const seen = { ...state.seen }
      if (old && (p.query !== old.query || p.description !== old.description)) delete seen[p.id]
      const lastDay =
        !state.projects.length && !input.scan && due({ ...state, projects }, new Date())
          ? localDay(new Date())
          : state.lastDay
      store.set({ ...state, projects, seen, lastDay })
      if (input.scan) void run([p], projects.length === 1 && due(store.get(), new Date()))
    } else if (route === 'delete' && old) {
      const seen = { ...state.seen }
      delete seen[old.id]
      store.set({
        ...state,
        seen,
        projects: state.projects.filter((x) => x !== old),
        reports: state.reports.filter((r) => r.projectId !== old.id),
      })
    } else if (route === 'run') {
      const list = old ? [old] : state.projects.filter((p) => p.enabled)
      if (!list.length || (input.id && !old)) throw new Invalid('No available project')
      void run(list, (!old || state.projects.length === 1) && due(state, new Date()))
    } else if (route === 'test') {
      const message = state.settings.language === 'zh' ? '测试通知 · 恶魔之铃已就绪' : 'Devil’s Bell is ready'
      return { delivery: await notify(state.settings, message, desktop, dependencies.send) }
    } else throw new Invalid('Unknown action')
    return view()
  }
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; frame-ancestors 'none'; object-src 'none'; base-uri 'none'; form-action 'none'",
    )
    res.setHeader('Referrer-Policy', 'no-referrer')
    const send = (code, json) => {
      res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' })
      res.end(JSON.stringify(json))
    }
    if (
      !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/.test(req.headers.host || '') ||
      (req.headers.origin && req.headers.origin !== 'http://' + req.headers.host)
    )
      return send(403, { error: 'Local requests only' })
    try {
      if (req.method === 'POST' && req.url.startsWith('/api/') && req.headers['x-bell'] === '1')
        return send(200, await api(req.url.slice(5), await body(req)))
      const file = req.url === '/' ? 'index.html' : req.url.slice(1)
      if (req.method === 'GET' && /^[a-z0-9-]+\.(js|html|css|svg|png)$/.test(file)) {
        const buf = await readFile(join(dir, file))
        res.writeHead(200, { 'Content-Type': mime[extname(file)] })
        return res.end(buf)
      }
      send(404, { error: 'Not found' })
    } catch (e) {
      if (e.code === 'ENOENT') return send(404, { error: 'Not found' })
      if (e instanceof Invalid) return send(400, { error: e.message })
      send(500, { error: 'Local service error' })
    }
  })
  await new Promise((resolve, reject) => server.once('error', reject).listen(port, host, resolve))
  const timer = auto ? setInterval(tick, 15000) : null
  if (auto) tick()
  return {
    url: 'http://127.0.0.1:' + server.address().port,
    close: () => {
      clearInterval(timer)
      server.close()
    },
    tick,
  }
}
if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  const app = await start({
    port: Number(process.env.PORT || 4317),
    host: process.env.BELL_HOST || '127.0.0.1',
  })
  console.log("Devil's Bell · " + app.url)
}
