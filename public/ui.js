let lang = 'zh'
export function language(value) {
  lang = value
  document.documentElement.lang = lang === 'zh' ? 'zh-CN' : 'en'
}
export const t = (zh, en) => (lang === 'zh' ? zh : en)
export const esc = (x) =>
  String(x ?? '').replace(
    /[&<>"']/g,
    (s) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[s],
  )
export const icon = (name, cls = '') =>
  `<svg aria-hidden="true" class="icon ${cls}"><use href="/icons.svg#${name}"/></svg>`
export const btn = (action, label, i, cls = '', value = '', disabled = false) =>
  `<button type="button" class="${cls}" data-action="${action}" data-value="${esc(value)}" ${!label ? 'aria-label="' + esc(i) + '"' : ''} ${disabled ? 'disabled' : ''}>${i ? icon(i) : ''}${label}</button>`
export const field = (key, label, value = '', placeholder = '', extra = '', type = 'text') =>
  `<label>${label}<input type="${type}" name="${key}" value="${esc(value)}" placeholder="${esc(placeholder)}" ${extra}></label>`
export const sourceName = (key) =>
  ({
    rss: 'RSS / Atom',
    journal: t('指定期刊', 'Journal'),
    openalex: 'OpenAlex',
    pubmed: 'PubMed',
    github: 'GitHub',
    crossref: 'Crossref',
    arxiv: 'arXiv',
  })[key]
export function sourceTitle(s) {
  let value = s.value
  if (s.type === 'rss') {
    try {
      value = new URL(value).hostname
    } catch {}
  }
  return sourceName(s.type) + (value ? ' · ' + value : '')
}
export const sourceSets = () => [
  ['arxiv', 'Layers3', 'arXiv', t('按关键词或学科分类追踪预印本', 'Search preprints by phrase or category')],
  [
    'journal',
    'BookOpen',
    t('指定期刊', 'Journals'),
    t('按刊名或 ISSN 关注特定期刊', 'Watch by journal name or ISSN'),
  ],
  ['pubmed', 'FlaskConical', 'PubMed', t('检索生命科学与医学文献', 'Search biomedical literature')],
  [
    'rss',
    'Rss',
    t('自定义订阅', 'Custom feeds'),
    t('导入期刊、会议或实验室 RSS', 'Connect journal, lab or conference feeds'),
  ],
]
export const levelName = (l) =>
  ({ high: t('高危', 'High'), medium: t('警惕', 'Priority'), low: t('关注', 'Related') })[l]
export const date = (iso) =>
  new Date(iso).toLocaleString(t('zh-CN', 'en-GB'), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  })
