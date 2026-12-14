import { esc, icon, btn, t, sourceName, field } from './ui.js'
function check(name, label, on, hint = '') {
  return `<label class="switch"><input name="${name}" type="checkbox" ${on ? 'checked' : ''}><span>${label}${hint ? '<small>' + hint + '</small>' : ''}</span></label>`
}
const raw = (form, key) => String(form.get(key) ?? '').trim()
const pick = (type, list) => list.filter((s) => s.type === type)
const keys = ['arxiv', 'crossref', 'pubmed', 'openalex', 'github', 'journal', 'rss']
function multi(key, src, placeholder) {
  return `<textarea data-for="${key}" name="${key}-value" rows="2" placeholder="${esc(placeholder)}">${esc(
    pick(key, src)
      .map((s) => s.value)
      .join('\n'),
  )}</textarea>`
}
export function editor(p, preset, ai) {
  const list = p?.sources || [{ type: preset || 'arxiv', value: '' }]
  return `<form id="project" data-id="${p?.id || ''}">
  <div class="row"><h2>${p ? t('编辑项目', 'Edit project') : t('新建研究项目', 'New project')}</h2>${btn('close', '', 'X', 'square')}</div>
  ${field('name', t('项目名称', 'Project name'), p?.name, t('例如，单细胞成像', 'Single-cell imaging'), 'required maxlength="90"')}
  ${field('query', t('公开检索词', 'Public search phrase'), p?.query, 'single cell imaging', 'required maxlength="200"')}
  <small>${t('建议用一个英文短语。检索接口只接收公开词，期刊与 RSS 在本地筛选。', 'Use a short phrase. Journal and RSS results are matched locally.')}</small>
  <label>${t('研究描述', 'Research plan')}<textarea name="description" rows="3" maxlength="8000" placeholder="${t('研究问题、方法、创新点、关键术语或摘要。建议包含英文关键词。', 'Problem, method, contribution, terms or abstract')}">${esc(p?.description)}</textarea></label>
  <small class="${ai ? 'warn' : ''}">${icon(ai ? 'TriangleAlert' : 'LockKeyhole')} ${ai ? t('模型已开启，研究描述将发往所配置的模型接口。', 'AI enabled. The configured endpoint receives your plan.') : t('默认只在本机比对，开启模型后才会发往指定接口。', 'Local by default. Only sent to a model when enabled.')}</small>
  <div class="row"><h3>${t('监测来源', 'Sources')}</h3><small>${t('可多选', 'Select one or more')}</small></div>
  <div class="choices">${keys.map((k) => check(k, sourceName(k), pick(k, list).length)).join('')}</div>
  <div data-extra="arxiv">${field('arxiv-value', t('arXiv 分类（可选）', 'arXiv category (optional)'), pick('arxiv', list)[0]?.value, 'cs.CV')}</div>
  <label data-extra="journal">${t('刊名或 ISSN，每行一个。建议优先用 ISSN。', 'One journal or ISSN per line. ISSN recommended.')}
  ${multi('journal', list, 'Nature Methods\n1548-7105')}</label>
  <label data-extra="rss">${t('RSS / Atom 地址，每行一个', 'RSS / Atom URL, one per line')}
  ${multi('rss', list, 'https://www.nature.com/nmeth.rss')}</label>
  <div class="inline">${field('days', t('回溯天数', 'Lookback days'), p?.days || 7, '', 'required min="1" max="31"', 'number')}${check('enabled', t('加入每日监测', 'Run daily'), p?.enabled ?? true)}</div>
  <div class="actions end">${btn('close', t('取消', 'Cancel'), '', 'quiet')}<button type="submit">${t('仅保存', 'Save')}</button>
  <button type="submit" class="primary" value="scan">${icon('ScanLine')}${t('保存并监测', 'Save & scan')}</button></div></form>`
}
export function readProject(form, scan) {
  const data = new FormData(form),
    sources = []
  for (const type of keys.filter((k) => data.has(k))) {
    const values = raw(data, type + '-value')
    if (['journal', 'rss'].includes(type) && !values)
      throw Error(t('请填写所选来源的内容', 'Enter selected source values'))
    for (const value of new Set(values.split(/\n/).map((v) => v.trim()))) {
      if (value || !['journal', 'rss'].includes(type)) sources.push({ type, value })
    }
  }
  if (!sources.length) throw Error(t('至少选择一个来源', 'Select a source'))
  return {
    id: form.dataset.id,
    scan,
    sources,
    name: raw(data, 'name'),
    query: raw(data, 'query'),
    description: raw(data, 'description'),
    days: raw(data, 'days'),
    enabled: data.has('enabled'),
  }
}
function secret(s, key, label, hint) {
  return (
    field(
      key,
      label,
      s[key] ? '' : undefined,
      s[key] ? t('已保存，留空保持不变', 'Saved · leave blank to keep') : hint,
      'autocomplete="new-password" data-secret="1"',
      'password',
    ) + (s[key] ? check('clear-' + key, t('清除已保存的值', 'Clear saved value'), false) : '')
  )
}
function panel(iconName, title, body) {
  return `<section class="panel"><h2>${icon(iconName)}${title}</h2>${body}</section>`
}
export function preferences(state, page) {
  const s = state.settings,
    ai = page === 'model'
  const model =
    panel(
      'Cpu',
      t('相似度比对', 'Matching'),
      check(
        'ai',
        t('启用 AI 复核', 'Enable AI review'),
        s.ai,
        t(
          '默认使用本地词项匹配，模型只复核本地排序靠前的新记录。',
          'Local term matching runs first. The model reviews the top new records.',
        ),
      ) +
        `<div class="notice warn">${icon('LockKeyhole')}${t('启用后，所有项目的研究描述、检索词和候选论文标题与摘要将发给下方接口，可能产生费用。只使用可信服务。', 'When enabled, all project plans, queries, candidate titles and abstracts go to this endpoint. Fees may apply. Use a trusted service.')}</div>` +
        field(
          'baseUrl',
          t('OpenAI 兼容接口地址', 'OpenAI-compatible base URL'),
          s.baseUrl,
          'http://127.0.0.1:11434/v1',
        ) +
        `<small>${t('支持本机 Ollama。更换接口后需重新填写密钥。', 'Supports local Ollama. Re-enter your key after changing endpoints.')}</small>` +
        field('model', t('模型名称', 'Model name'), s.model, 'qwen3:8b') +
        secret(s, 'apiKey', 'API Key', t('本地服务可留空', 'Optional for local models')) +
        field(
          'budget',
          t('每个项目每次最多复核条数', 'Max reviews per project per scan'),
          s.budget,
          '',
          'min="1" max="30" required',
          'number',
        ),
    ) +
    panel(
      'KeyRound',
      t('检索接口', 'Search API'),
      secret(s, 'openalexKey', 'OpenAlex API Key', t('可选，遇到限流时可配置', 'Optional')),
    )
  const prefs =
    panel(
      'Clock3',
      t('每日监测', 'Daily scan'),
      check(
        'schedule',
        t('每天自动监测', 'Run automatically'),
        s.schedule,
        t(
          '无新线索也会通知。程序需要在后台运行，当天错过时间会补跑。',
          'Receive quiet-day updates, too. Keep the app running. Missed runs catch up the same day.',
        ),
      ) +
        field('time', t('开始时间', 'Start time') + ' · ' + esc(state.zone), s.time, '', 'required', 'time') +
        check(
          'desktop',
          state.native
            ? t('系统桌面通知', 'Native desktop notifications')
            : t('浏览器通知', 'Browser notifications'),
          s.desktop,
          state.native
            ? t('关闭窗口后，应用会保留在托盘中。', 'Close the window to continue in the tray.')
            : t('网页需保持打开。请通过测试通知授予权限。', 'Keep this page open. Test to grant permission.'),
        ) +
        (state.canStartup ? check('startup', t('登录系统时自动启动', 'Launch at login'), s.startup) : ''),
    ) +
    panel(
      'Smartphone',
      t('手机推送', 'Mobile push'),
      `<p>${t('任选一种或多种。只推送统计摘要，不含项目名和研究原文。建议使用有访问控制的私有主题。', 'Choose one or more. Only counts are sent. Use access-controlled topics.')}</p>` +
        secret(s, 'ntfy', t('ntfy 主题地址', 'ntfy topic URL'), 'https://ntfy.sh/private-topic') +
        secret(s, 'ntfyToken', 'ntfy Access Token', t('可选', 'Optional')) +
        secret(s, 'bark', t('Bark 设备地址', 'Bark device URL'), 'https://api.day.app/device-key') +
        secret(s, 'bot', 'Telegram Bot Token', '123456:…') +
        secret(s, 'chat', 'Telegram Chat ID', '12345678'),
    )
  return `<form id="preferences" class="prefs">${ai ? model : prefs}
    <p>${t('配置文件保存在本机，密钥未加密。请勿共享数据目录。', 'Settings are stored locally in plain text. Keep your data directory private.')}</p>
    <div class="actions end">${ai ? '' : btn('test', t('测试已保存的通知', 'Test saved settings'), 'Send')}<button class="primary" type="submit">${icon('Save')}${t('保存设置', 'Save settings')}</button></div></form>`
}
export function readSettings(form) {
  const result = {}
  for (const input of form.querySelectorAll('input')) {
    const key = input.name
    if (key.startsWith('clear-')) continue
    if (input.dataset.secret) {
      if (form.elements['clear-' + key]?.checked) result[key] = ''
      else if (input.value.trim()) result[key] = input.value.trim()
    } else result[key] = input.type === 'checkbox' ? input.checked : input.value
  }
  return result
}
