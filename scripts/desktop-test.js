import { _electron as electron } from 'playwright-core'
import { strict as assert } from 'node:assert'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import path from 'node:path'

const temp = mkdtempSync(path.join(tmpdir(), 'devils-bell-'))
const env = { ...process.env, BELL_DATA: temp }
delete env.ELECTRON_RUN_AS_NODE
const app = await electron.launch({
  executablePath: path.resolve("release/win-unpacked/Devil's Bell.exe"),
  args: ['--hidden', '--user-data-dir=' + path.join(temp, 'profile')],
  env,
  timeout: 20000,
})
try {
  const page = await app.firstWindow({ timeout: 10000 })
  await page.waitForSelector('.hero', { timeout: 10000 })
  await page.click('button[data-action="demo"]', { timeout: 6000 })
  assert.ok((await page.textContent('dialog')).includes('示例日报'))
  assert.ok(await app.evaluate(({ app }) => app.isPackaged))
  console.log('Packaged app loaded and opened the demo report')
} finally {
  await app.close()
}
