import { test } from 'node:test'
import assert from 'node:assert/strict'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { start } from '../server.js'
import { openStore, project, initial } from '../src/state.js'

const newDir = () => mkdtempSync(join(tmpdir(), 'bell-test-'))
const input = {
  name: 'Secret topic',
  query: 'single cell',
  description: 'Private plan',
  days: '7',
  sources: [{ type: 'pubmed', value: '' }],
}
const post = (url, route, data = {}, extra = {}) =>
  fetch(url + '/api/' + route, {
    method: 'POST',
    headers: { 'X-Bell': '1', ...extra },
    body: JSON.stringify(data),
  })
test('scheduled batch persists after restart, sends one summary, prevents overlap', async (t) => {
  const dataDir = newDir()
  const state = initial()
  state.projects = [project(input), project(input), project({ ...input, enabled: false })]
  state.settings.time = '00:00'
  openStore(dataDir).set(state)
  const delivered = []
  const options = {
    port: 0,
    dataDir,
    auto: false,
    desktop: (m) => delivered.push(m),
    dependencies: {
      collect: async () => {
        await sleep(50)
        return { papers: [] }
      },
    },
  }
  const app = await start(options)
  t.after(app.close)
  app.tick()
  app.tick()
  assert.equal((await post(app.url, 'run')).status, 400)
  for (let i = 0; i < 100 && !delivered.length; i++) await sleep(10)
  assert.equal(delivered.length, 1)
  assert.match(delivered[0], /未发现/)
  const stored = openStore(dataDir).get()
  assert.equal(stored.reports.length, 2)
  assert.equal(stored.reports[0].batch, stored.reports[1].batch)
  const next = await start(options)
  t.after(next.close)
  next.tick()
  assert.equal((await (await post(next.url, 'state')).json()).running, null)
})
test('local API rejects cross-site writes and secret disclosure', async (t) => {
  const app = await start({ port: 0, dataDir: newDir(), auto: false })
  t.after(app.close)
  assert.equal((await post(app.url, 'state', {}, { Origin: 'https://example.org' })).status, 403)
  assert.notEqual((await fetch(app.url + '/api/state', { method: 'POST' })).status, 200)
  const saved = await post(app.url, 'settings', { apiKey: 'test-personal-secret' })
  assert.doesNotMatch(await saved.text(), /test-personal-secret/)
  assert.equal((await post(app.url, 'project', { ...input, query: '' })).status, 400)
  assert.equal((await post(app.url, 'project', input)).status, 200)
  const p = await (await post(app.url, 'state')).json()
  assert.equal(p.projects.length, 1)
  assert.equal((await post(app.url, 'delete', { id: p.projects[0].id })).status, 200)
  assert.equal((await (await post(app.url, 'state')).json()).projects.length, 0)
})
