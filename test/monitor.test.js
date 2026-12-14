import { test } from 'node:test'
import assert from 'node:assert/strict'
import { initial, settings, overview, project } from '../src/state.js'
import { parseFeed, collect, clean } from '../src/sources.js'
import { scan, due, localDay, digest, notify } from '../src/monitor.js'
import { modelMatch, localMatch, level } from '../src/match.js'

const plan = project({
  name: 'Private plan',
  description: 'fluorescent reconstruction tracking cells',
  query: 'light sheet',
  sources: [{ type: 'arxiv' }, { type: 'rss', value: 'https://example.com/feed' }],
  days: 7,
})
const work = clean({
  title: 'Light sheet',
  abstract: plan.description,
  doi: 'https://doi.org/10.01/AbC',
  url: 'https://doi.org/10.01/AbC',
})
const now = new Date(2026, 1, 8, 9, 0)
const options = initial().settings
const batch = async () => ({ papers: [work] })
const feed =
  '<!DOCTYPE rss><rss><channel><title>Journal</title><item><title>Light sheet</title><dc:title>Light sheet</dc:title><link>https://example.com/a</link><description><![CDATA[<a>microscopy</a>]]></description><dc:date>2026-02-08</dc:date></item></channel></rss>'

test('schedule respects local time, pause, wake and same-day deduplication', () => {
  const s = { ...initial(), projects: [plan] }
  assert.ok(!due(s, new Date(+now - 1)))
  assert.ok(due(s, now))
  assert.ok(due(s, new Date(+now + 3600000)))
  assert.ok(!due({ ...s, lastDay: localDay(now) }, now))
  assert.ok(!due({ ...s, projects: [{ ...plan, enabled: false }] }, now))
  assert.ok(!due({ ...s, settings: { ...options, schedule: false } }, now))
})
test('RSS, Atom, relative links, duplicate dc:title and HTML cleanup', () => {
  const [p] = parseFeed(feed)
  assert.equal(p.abstract, 'microscopy')
  assert.equal(p.title, 'Light sheet')
  const [a] = parseFeed(
    '<feed><title>new</title><entry><link href="/paper"/><author><name>Y</name></author><title>Atom</title></entry></feed>',
    'https://example.org/rss',
  )
  assert.equal(a.url, 'https://example.org/paper')
  assert.equal(a.authors, 'Y')
  assert.equal(clean({ url: 'javascript:alert()' }).url, '')
  assert.throws(() => parseFeed('<html><body>blocked</body></html>'))
  assert.throws(() => parseFeed('<!DOCTYPE a [<!ENTITY msg "ab">]><feed/>'))
})
test('RSS uses the requested window, arXiv falls back only to a chosen category', async () => {
  assert.equal((await collect(plan.sources[1], plan.query, '2026-03-01', async () => feed)).papers.length, 0)
  const get = async (url) => {
    if (url.includes('api/query')) throw Error('HTTP 429')
    return feed
  }
  const r = await collect({ type: 'arxiv', value: 'cs.CV' }, 'test', '2026-02-01', get)
  assert.ok(r.limited && r.fallback)
  assert.equal(r.papers.length, 1)
  await assert.rejects(() => collect({ type: 'arxiv', value: '' }, 'test', '2026-02-01', get))
})
test('journal name resolves to an exact ISSN, never sends private text', async () => {
  let count = 0
  const get = async (u) => {
    const url = new URL(u)
    assert.ok(!decodeURI(u).includes('fluorescent'))
    count++
    if (url.pathname === '/journals')
      return JSON.stringify({ message: { items: [{ title: 'Journal A', ISSN: ['1234-5678'] }] } })
    assert.match(url.searchParams.get('filter'), /issn:1234-5678/)
    return JSON.stringify({ message: { items: [{ title: ['paper'], DOI: '10.1/A' }], 'total-results': 101 } })
  }
  const result = await collect({ type: 'journal', value: 'Journal A' }, 'text', '2026-01-01', get)
  assert.equal(count, 2)
  assert.equal(result.papers[0].doi, '10.1/a')
  assert.ok(result.limited)
  await assert.rejects(() => collect({ type: 'journal', value: 'Other' }, '', '2026-01-01', get), /ISSN/)
})
test('PubMed article XML, OpenAlex inverted index and GitHub adapter', async () => {
  const stub = async (u) =>
    u.includes('esearch')
      ? '{"esearchresult":{"count":"1","idlist":["99"]}}'
      : '<PubmedArticleSet><PubmedArticle><MedlineCitation><PMID Version="1">99</PMID><Article><ArticleTitle>Title</ArticleTitle><Abstract><AbstractText Label="A">A</AbstractText><AbstractText>B</AbstractText></Abstract></Article></MedlineCitation></PubmedArticle></PubmedArticleSet>'
  const pub = await collect({ type: 'pubmed' }, 'term', '2026-01-01', stub)
  assert.equal(pub.papers[0].abstract, 'A B')
  assert.match(pub.papers[0].url, /99/)
  const alex = await collect({ type: 'openalex' }, 'term', '2026-01-01', async () =>
    JSON.stringify({
      meta: { count: 1 },
      results: [{ title: 'New', abstract_inverted_index: { second: [1], first: [0] } }],
    }),
  )
  assert.equal(alex.papers[0].abstract, 'first second')
  const repo = await collect({ type: 'github' }, 'term', '2026-01-01', async () =>
    JSON.stringify({ total_count: 1, items: [{ full_name: 'a/repo' }] }),
  )
  assert.equal(repo.papers[0].title, 'a/repo')
})
test('deduplication across sources and days using DOI or normalized title', async () => {
  const get = async (s) => ({ papers: [s.type === 'arxiv' ? work : { ...work, title: 'Revised title' }] })
  const a = await scan(plan, options, {}, { collect: get, now })
  assert.equal(a.report.count, 1)
  assert.equal(a.report.findings.length, 1)
  assert.deepEqual(a.report.findings[0].sources, [0, 1])
  const b = await scan(plan, options, a.seen, {
    collect: async () => ({ papers: [{ ...work, doi: '', title: 'LIGHT: SHEET' }] }),
    now,
  })
  assert.equal(b.report.fresh, 0)
  assert.equal(b.report.findings.length, 0)
  assert.match(digest([b.report], 'zh'), /未发现/)
})
test('a failed source is never a clean negative and cannot leak its URL', async () => {
  const fail = async () => {
    throw Error('https://example.com/secret')
  }
  const r = await scan(plan, options, {}, { collect: fail, now })
  assert.ok(r.report.partial)
  assert.doesNotMatch(JSON.stringify(r.report), /secret/)
  assert.match(digest([r.report], 'zh'), /无法判断/)
  const partial = await scan(
    plan,
    options,
    {},
    { collect: (s) => (s.type === 'arxiv' ? fail() : batch()), now },
  )
  assert.equal(partial.report.findings.length, 1)
  assert.match(digest([partial.report], 'zh'), /覆盖不完整/)
})
test('scores support Chinese, cap title-only matches, and honor thresholds', () => {
  assert.equal(level(localMatch(plan, work).score), 'high')
  assert.equal(
    level(localMatch({ description: '', query: '单细胞' }, { title: '单细胞图像', abstract: '' }).score),
    'low',
  )
  assert.equal(localMatch(plan, { title: 'pasta', abstract: '' }).score, 0)
  assert.deepEqual([24, 25, 60, 80].map(level), ['none', 'low', 'medium', 'high'])
})
test('model is opt-in, budget is enforced, malformed responses fall back', async () => {
  let calls = 0
  const model = async () => {
    calls++
    throw Error('broken')
  }
  const r = await scan(plan, options, {}, { collect: batch, modelMatch: model })
  assert.equal(calls, 0)
  const ai = { ...options, ai: true, budget: 1 }
  const fail = await scan(plan, ai, {}, { collect: batch, modelMatch: model })
  assert.ok(fail.report.partial)
  assert.equal(fail.report.findings[0].engine, 'local')
  assert.equal(r.report.findings.length, 1)
  const result = await scan(
    plan,
    ai,
    {},
    {
      collect: async () => ({ papers: [work, { ...work, doi: '', title: 'Other' }] }),
      modelMatch: async () => ({ score: 81, engine: 'AI' }),
    },
  )
  assert.equal(result.report.modelCount, 1)
  assert.equal(result.report.findings[0].engine, 'AI')
  await assert.rejects(() => modelMatch(plan, work, ai, async () => '{}'))
  const valid = await modelMatch(plan, work, ai, async () =>
    JSON.stringify({ choices: [{ message: { content: '{"score":88,"overlap":"x","difference":"y"}' } }] }),
  )
  assert.equal(valid.score, 88)
})
test('credentials are redacted, never forwarded to a changed API origin', () => {
  const before = settings(
    { apiKey: 'password', ntfy: 'https://example.org/me', ntfyToken: 'secret' },
    options,
  )
  const data = overview({ ...initial(), settings: before })
  assert.equal(data.settings.apiKey, true)
  assert.doesNotMatch(JSON.stringify(data), /password|secret|example.org/)
  const next = settings({ baseUrl: 'https://example.org', ntfy: 'https://example.org/other' }, before)
  assert.equal(next.apiKey, '')
  assert.equal(next.ntfyToken, '')
  assert.throws(() => settings({ time: '25:68' }, before))
  assert.throws(() => project({ ...plan, sources: [{ type: 'rss', value: 'file:///private' }] }))
})
test('notification transports are independent, payloads have no project text', async () => {
  const calls = []
  const { report } = await scan(plan, options, {}, { collect: batch })
  const result = await notify(
    { ...options, ntfy: 'https://ntfy.sh/test', bark: 'https://example.org/key', bot: '123:a', chat: '123' },
    digest([report], 'en'),
    () => {
      throw Error('offline')
    },
    async (...args) => calls.push(args),
  )
  assert.equal(calls.length, 3)
  assert.equal(result.length, 4)
  assert.ok(result[0].error)
  assert.doesNotMatch(JSON.stringify(calls), /Private plan|fluorescent/)
})
