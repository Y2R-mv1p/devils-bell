import { XMLParser, XMLValidator } from 'fast-xml-parser'
import { setTimeout as sleep } from 'node:timers/promises'

export const types = ['arxiv', 'crossref', 'journal', 'pubmed', 'openalex', 'rss', 'github']
const array = (x) => (x == null ? [] : Array.isArray(x) ? x : [x])
const xml = new XMLParser({
  ignoreAttributes: false,
  parseTagValue: false,
  processEntities: false,
  removeNSPrefix: true,
})
function parseXML(raw) {
  if (/<!ENTITY/i.test(raw) || XMLValidator.validate(raw) !== true) throw Error('Invalid XML')
  return xml.parse(raw)
}
export function plain(x) {
  if (typeof x === 'object' && x !== null) return Object.values(x).map(plain).join(' ').trim()
  return String(x ?? '')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;|&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}
export function safeLink(s, base) {
  if (!s) return ''
  try {
    const url = new URL(s, base)
    return /^https?:$/.test(url.protocol) && !url.username && !url.password ? url.href : ''
  } catch {
    return ''
  }
}
export const dateUTC = (d) => d.toISOString().slice(0, 10)
function asDate(s) {
  const d = new Date(s || 'invalid')
  return Number.isFinite(+d) ? dateUTC(d) : ''
}
export function clean(p) {
  return {
    title: plain(p.title).slice(0, 600),
    abstract: plain(p.abstract).slice(0, 4500),
    venue: plain(p.venue).slice(0, 160),
    authors: plain(p.authors).slice(0, 450),
    doi: plain(p.doi)
      .replace(/^https?:\/\/(dx\.)?doi.org\//i, '')
      .toLowerCase()
      .slice(0, 300),
    url: safeLink(p.url || (p.doi && /^10\.\d+\//.test(p.doi) ? 'https://doi.org/' + p.doi : '')).slice(
      0,
      1800,
    ),
    date: asDate(p.date),
  }
}
export function parseFeed(raw, base) {
  const doc = parseXML(raw)
  const channel = doc.feed || doc.rss?.channel || doc.RDF?.channel
  if (!channel || doc.html) throw Error('Expected RSS or Atom')
  if (channel['totalResults'] && !channel.entry && Number(channel['totalResults']) > 0)
    throw Error('Missing entries')
  return array(channel.entry || channel.item || doc.RDF?.item).map((e) => {
    const links = array(e.link)
    const href =
      links.find((l) => l['@_rel'] === 'alternate')?.['@_href'] ||
      links.find((l) => typeof l === 'string') ||
      links[0]?.['@_href'] ||
      e.id ||
      e.guid
    if (plain(e.title).toLowerCase() === 'error' && doc.feed) throw Error('Feed returned an error')
    return clean({
      title: array(e.title)[0],
      abstract: e.summary || e.description || e.encoded || e.content,
      url: safeLink(href, base),
      venue: e.publicationName || channel.title,
      doi: e.doi || (String(href).includes('doi.org/') ? href : ''),
      authors: array(e.author || e.creator)
        .map((a) => plain(a.name || a))
        .join(', '),
      date: e.published || e.pubDate || e.date || e.updated,
    })
  })
}
export async function request(url, init = {}, limit = 8_000_000, timeout = 22_000) {
  const res = await fetch(url, {
    redirect: 'error',
    signal: AbortSignal.timeout(timeout),
    ...init,
    headers: { 'User-Agent': 'DevilsBell/0.1 (personal literature monitor)', ...init.headers },
  })
  if (!res.ok) {
    await res.body?.cancel()
    throw Error('HTTP ' + res.status)
  }
  let size = 0
  const chunks = []
  for await (const part of res.body || []) {
    size += part.length
    if (size > limit) throw Error('Response too large')
    chunks.push(part)
  }
  return Buffer.concat(chunks).toString('utf8')
}
const endpoint = (base, params) => base + '?' + new URLSearchParams(params)
function crossDate(d) {
  const a = d?.['date-parts']?.[0]
  return a?.length === 3 ? a.map((x) => String(x).padStart(2, '0')).join('-') : ''
}
function decodeIndex(index) {
  return Object.entries(index || {})
    .flatMap(([word, positions]) => positions.map((n) => [n, word]))
    .sort((a, b) => a[0] - b[0])
    .map((x) => x[1])
    .join(' ')
}
let nextArxiv = 0
const cap = 100
export async function collect(source, query, from, get = request, openalexKey = '') {
  const { type, value } = source
  const json = async (url, params) => JSON.parse(await get(endpoint(url, params)))
  let papers, total
  switch (type) {
    case 'rss':
      papers = parseFeed(await get(value), value)
      break
    case 'arxiv': {
      if (get === request) {
        const now = Date.now(),
          start = Math.max(now, nextArxiv)
        nextArxiv = start + 3200
        if (start > now) await sleep(start - now)
      }
      const search = (value ? 'cat:' + value + ' AND ' : '') + 'all:"' + query.replaceAll('"', '') + '"'
      try {
        const raw = await get(
          endpoint('https://export.arxiv.org/api/query', {
            search_query: search,
            sortBy: 'submittedDate',
            sortOrder: 'descending',
            max_results: cap,
          }),
        )
        papers = parseFeed(raw).map((p) => ({ ...p, venue: 'arXiv' }))
      } catch (err) {
        if (!value) throw err
        const url = 'https://rss.arxiv.org/rss/' + value
        const feed = parseFeed(await get(url), url).filter((p) => p.title && (!p.date || p.date >= from))
        return { papers: feed.slice(0, 500), limited: true, fallback: true }
      }
      if (papers.at(-1)?.date >= from && papers.length >= cap) total = cap + 1
      break
    }
    case 'crossref':
    case 'journal': {
      const args = { 'from-created-date': from }
      if (type === 'journal') {
        if (/^\d{4}-\d{3}[\dxX]$/.test(value)) args.issn = value.toUpperCase()
        else {
          const results = await json('https://api.crossref.org/journals', { query: value, rows: 30 })
          const exact = results.message.items.find(
            (j) => j.title.trim().toLowerCase() === value.toLowerCase(),
          )
          args.issn = exact?.['issn-type']?.find((x) => x.type === 'electronic')?.value || exact?.ISSN?.[0]
          if (!args.issn) throw Error('Use ISSN')
        }
      }
      const filters = Object.entries(args)
        .map(([k, v]) => k + ':' + v)
        .join(',')
      const params = { filter: filters, rows: cap, sort: 'created', order: 'desc' }
      if (type === 'crossref') params['query.bibliographic'] = query
      const meta = (await json('https://api.crossref.org/works', params)).message
      total = meta['total-results']
      papers = meta.items.map((p) =>
        clean({
          title: p.title?.[0],
          url: p.URL,
          abstract: p.abstract,
          venue: p['container-title']?.[0],
          authors: p.author?.map((a) => [a.given, a.family].join(' ')).join(', '),
          doi: p.DOI,
          date: crossDate(p['published-online']) || crossDate(p.published) || p.created?.['date-time'],
        }),
      )
      break
    }
    case 'openalex': {
      const meta = await json('https://api.openalex.org/works', {
        search: query,
        filter: 'from_publication_date:' + from,
        sort: 'publication_date:desc',
        per_page: cap,
        ...(openalexKey ? { api_key: openalexKey } : {}),
      })
      total = meta.meta.count
      papers = meta.results.map((p) =>
        clean({
          title: p.title,
          abstract: decodeIndex(p.abstract_inverted_index),
          doi: p.doi,
          url: p.doi || p.id,
          venue: p.primary_location?.source?.display_name,
          authors: p.authorships?.map((a) => a.author.display_name).join(', '),
          date: p.publication_date,
        }),
      )
      break
    }
    case 'pubmed': {
      const base = 'https://eutils.ncbi.nlm.nih.gov/entrez/eutils/'
      const meta = (
        await json(base + 'esearch.fcgi', {
          db: 'pubmed',
          term: query,
          retmode: 'json',
          sort: 'pub date',
          datetype: 'edat',
          mindate: from.replaceAll('-', '/'),
          maxdate: '3000/01/01',
          retmax: cap,
        })
      ).esearchresult
      if (meta.errorlist || meta.error) throw Error('PubMed query error')
      total = Number(meta.count)
      if (!meta.idlist.length) {
        papers = []
        break
      }
      if (get === request) await sleep(400)
      const raw = await get(
        endpoint(base + 'efetch.fcgi', { db: 'pubmed', retmode: 'xml', id: meta.idlist.join(',') }),
      )
      const records = parseXML(raw).PubmedArticleSet?.PubmedArticle
      if (!records) throw Error('Missing PubMed records')
      papers = array(records).map(({ MedlineCitation: c, PubmedData: d }) => {
        const a = c.Article,
          pd = array(a.ArticleDate)[0] || a.Journal?.JournalIssue?.PubDate
        const doi = array(d?.ArticleIdList?.ArticleId).find((x) => x['@_IdType'] === 'doi')
        return clean({
          title: a.ArticleTitle,
          abstract: array(a.Abstract?.AbstractText)
            .map((x) => plain(x['#text'] || x))
            .join(' '),
          venue: a.Journal?.Title,
          url: 'https://pubmed.ncbi.nlm.nih.gov/' + plain(c.PMID?.['#text'] || c.PMID) + '/',
          authors: array(a.AuthorList?.Author)
            .map((x) => x.LastName)
            .join(', '),
          doi: doi?.['#text'],
          date: pd?.Day ? [pd.Year, pd.Month, pd.Day].join(' ') : '',
        })
      })
      break
    }
    case 'github': {
      const meta = await json('https://api.github.com/search/repositories', {
        q: query + ' created:>=' + from,
        per_page: cap,
        sort: 'updated',
      })
      total = meta.incomplete_results ? cap + 1 : meta.total_count
      papers = meta.items.map((p) =>
        clean({
          title: p.full_name,
          abstract: p.description,
          url: p.html_url,
          date: p.created_at,
          authors: p.owner?.login,
          venue: 'GitHub',
        }),
      )
      break
    }
    default:
      throw Error('Unknown source')
  }
  if (papers.length && !papers.some((p) => p.title)) throw Error('Missing titles')
  const inRange = papers.filter(
    (p) => p.title && (!['arxiv', 'rss'].includes(type) || !p.date || p.date >= from),
  )
  const limit = type === 'rss' ? 500 : cap
  return { papers: inRange.slice(0, limit), limited: total > limit || inRange.length > limit }
}
