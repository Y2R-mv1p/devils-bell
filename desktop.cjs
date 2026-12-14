const { app, BrowserWindow, Tray, Notification, Menu, shell, nativeImage, dialog } = require('electron')
const path = require('node:path')
const icon = path.join(__dirname, 'public', 'icon.png')
let window,
  tray,
  service,
  quitting = false
function show() {
  if (!window) return
  if (window.isMinimized()) window.restore()
  window.show()
  window.focus()
}
function desktop(body) {
  if (!Notification.isSupported()) throw Error('Notifications unavailable')
  const notice = new Notification({ title: "Devil's Bell", body, icon })
  notice.on('click', show)
  notice.show()
}
function startup(openAtLogin) {
  app.setLoginItemSettings({ openAtLogin, args: ['--hidden'] })
}
if (!app.requestSingleInstanceLock()) app.quit()
else {
  app.on('second-instance', show)
  app.on('activate', show)
  app.on('before-quit', () => {
    quitting = true
    service?.close()
  })
  app
    .whenReady()
    .then(async () => {
      app.setAppUserModelId('io.devilsbell.desktop')
      const { start } = await import('./server.js')
      service = await start({
        port: 0,
        desktop,
        startup: app.isPackaged && process.platform !== 'linux' ? startup : null,
      })
      window = new BrowserWindow({
        width: 1290,
        height: 855,
        minWidth: 850,
        minHeight: 620,
        show: false,
        title: "Devil's Bell",
        backgroundColor: '#101114',
        icon,
        autoHideMenuBar: true,
        webPreferences: { sandbox: true, nodeIntegration: false, contextIsolation: true },
      })
      window.webContents.setWindowOpenHandler(({ url }) => {
        if (/^https?:\/\//.test(url)) void shell.openExternal(url)
        return { action: 'deny' }
      })
      window.webContents.on('will-navigate', (e) => e.preventDefault())
      window.webContents.session.setPermissionRequestHandler((_, __, done) => done(false))
      window.on('close', (event) => {
        if (!quitting) {
          event.preventDefault()
          window.hide()
        }
      })
      tray = new Tray(nativeImage.createFromPath(icon).resize({ width: 20, height: 20 }))
      tray.setToolTip("Devil's Bell")
      tray.setContextMenu(
        Menu.buildFromTemplate([
          { label: "Devil's Bell", click: show },
          { type: 'separator' },
          { role: 'quit' },
        ]),
      )
      tray.on('click', show)
      await window.loadURL(service.url)
      if (!process.argv.includes('--hidden')) show()
    })
    .catch((err) => {
      dialog.showErrorBox("Devil's Bell", err.message)
      app.quit()
    })
}
