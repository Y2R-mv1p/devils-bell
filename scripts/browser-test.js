import { chromium } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { start } from '../server.js'
import { mkdtempSync, mkdirSync } from 'node:fs'
import path from 'node:path'
import { tmpdir } from 'node:os'

const paper = {
  title: 'Single cell imaging through scattering media',
  venue: 'Lab',
  url: 'https://example.org/',
  date: '2026-01-01',
  abstract: 'Optical microscopy and image reconstruction with structured illumination.',
  authors: '',
  doi: '10.000/example',
}
const app = await start({
  port: 0,
  auto: false,
  dataDir: mkdtempSync(path.join(tmpdir(), 'bell-ui-')),
  dependencies: { collect: async () => ({ papers: [paper] }) },
})
let browser
try {
  browser = await chromium.launch({ channel: process.env.BROWSER || 'chrome', headless: true })
  const page = await browser.newPage({ viewport: { width: 1330, height: 850 } })
  const errors = []
  page.on('pageerror', (err) => {
    errors.push(err.message)
    console.log(err)
  })
  page.setDefaultTimeout(7500)
  const click = (selector) => page.locator(selector).first().click()
  const action = (key, value = '') =>
    click(`[data-action="${key}"]${value ? '[data-value="' + value + '"]' : ''}`)
  mkdirSync('docs', { recursive: true })
  mkdirSync('.tmp', { recursive: true })
  await page.goto(app.url)
  await page.waitForSelector('.hero')
  await page.waitForLoadState('networkidle')
  await page.screenshot({ path: 'docs/overview.png' })
  await action('demo')
  await page.waitForSelector('details')
  await page.screenshot({ path: '.tmp/report.png' })
  await action('close')
  await action('lang')
  await page.mouse.move(0, 0)
  await page.waitForSelector('html[lang=en]')
  await page.screenshot({ path: 'docs/en.png' })
  await action('lang')
  await page.waitForSelector('html[lang="zh-CN"]')
  await page.setViewportSize({ width: 390, height: 844 })
  await page.screenshot({ path: '.tmp/phone.png', fullPage: true })
  await action('preset', 'journal')
  await page.fill('[name=name]', '示例研究')
  await page.fill('[name=query]', 'single cell imaging')
  await page.fill('[name=description]', 'Optical microscopy structured illumination')
  await page.fill('[name=journal-value]', 'Nature Methods')
  await page.screenshot({ path: '.tmp/create.png' })
  await click('[value=scan]')
  await page.waitForSelector('.report-row')
  await page.waitForFunction(() => document.querySelector('.hero h2')?.textContent.includes('1 条'))
  await page.setViewportSize({ width: 1280, height: 840 })
  await action('report')
  assert.ok(
    await page
      .locator('details')
      .textContent()
      .then((t) => t.includes('illumination')),
  )
  await action('close')
  await action('page', 'alerts')
  await page.fill('[name=search]', 'nonsense')
  await page.waitForSelector('#matches .empty')
  await action('page', 'projects')
  await action('toggle')
  await page.waitForSelector('.panel .pill:not(.ok)')
  await action('toggle')
  await page.waitForSelector('.panel .pill.ok')
  await action('page', 'settings')
  await page.fill('[name=time]', '15:48')
  await page.uncheck('[name=schedule]')
  await click('button[type=submit]')
  await page.waitForSelector('#toast:not([hidden])')
  await page.reload()
  await action('page', 'settings')
  assert.equal(await page.inputValue('[name=time]'), '15:48')
  await action('page', 'model')
  await page.screenshot({ path: '.tmp/settings.png' })
  await action('page', 'reports')
  assert.equal(await page.locator('.report-row').count(), 1)
  await action('page', 'projects')
  page.once('dialog', (dialog) => dialog.accept())
  await action('delete')
  await page.waitForSelector('.empty')
  assert.deepEqual(errors, [])
  console.log('Browser flows passed')
} finally {
  await browser?.close()
  app.close()
}
