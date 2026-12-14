const { app, BrowserWindow, ipcMain, dialog, safeStorage, shell } = require('electron')
const fs = require('node:fs'),
  path = require('node:path')
// Electron 40 下以 electron.exe . 启动时 app.isPackaged 为 true，不能用它区分测试模式
const testDir = process.env.ACC_TEST_DIR
if (testDir) app.setPath('userData', testDir)
if (!app.requestSingleInstanceLock()) app.quit()
else
  app.whenReady().then(async () => {
    app.setAppUserModelId('local.quaydeck.desktop')
    const dir = app.getPath('userData'),
      win = new BrowserWindow({
        icon: path.join(__dirname, '../assets/center.ico'),
        width: 1440,
        height: 950,
        minWidth: 800,
        minHeight: 610,
        backgroundColor: '#101113',
        autoHideMenuBar: true,
        webPreferences: {
          preload: path.join(__dirname, 'preload.cjs'),
          sandbox: true,
          contextIsolation: true,
          nodeIntegration: false,
        },
      })
    win.on('closed', () => app.quit())
    app.on('second-instance', () => {
      win.restore()
      win.focus()
    })
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    let timer
    const s = require('./store.cjs').open(dir, () => {
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (!win.isDestroyed()) win.webContents.send('update')
      }, 100)
    })
    const reg = require('./registry.cjs').registry(s),
      roots = new Set(),
      chosen = new Set()
    async function confirm(title, detail) {
      return (
        (
          await dialog.showMessageBox(win, {
            type: 'warning',
            buttons: ['拒绝', '允许本次'],
            defaultId: 0,
            cancelId: 0,
            message: title,
            detail,
          })
        ).response === 1
      )
    }
    function secret(id, key) {
      const ref = 'key-' + id + '.bin',
        file = path.join(dir, ref)
      if (key) {
        if (!safeStorage.isEncryptionAvailable()) throw Error('系统加密不可用')
        fs.writeFileSync(file, safeStorage.encryptString(key))
        s.run('insert or replace into credentials_metadata values(?,?,?)', id, ref, Date.now())
      }
      return fs.existsSync(file) ? safeStorage.decryptString(fs.readFileSync(file)) : ''
    }
    const api = {
      update: async () => {
        let f = (
          await dialog.showOpenDialog(win, {
            title: '选择可信安装包的 update.json',
            filters: [{ name: '版本清单', extensions: ['json'] }],
          })
        ).filePaths[0]
        if (!f) return
        let info = JSON.parse(fs.readFileSync(f, 'utf8'))
        if (
          !/^\d+\.\d+\.\d+$/.test(info.version) ||
          info.file !== 'Quaydeck-' + info.version + '-Setup.exe' ||
          info.version.localeCompare(app.getVersion(), undefined, { numeric: true }) <= 0
        )
          throw Error('版本无效或已是当前版本')
        let setup = path.join(path.dirname(f), info.file)
        let hash = require('crypto').createHash('sha256')
        for await (let buf of fs.createReadStream(setup)) hash.update(buf)
        if (hash.digest('hex').toUpperCase() !== info.sha256) throw Error('安装包校验失败')
        if (context.running.size) throw Error('请暂停任务后再更新')
        if (
          await confirm(
            '更新到 ' + info.version,
            '校验和一致，不能证明发布者身份。仅运行可信来源安装包。\n' + setup
          )
        ) {
          let err = await shell.openPath(setup)
          if (err) throw Error(err)
          app.quit()
        }
      },
      state: () => ({ ...s.state(), catalog: reg.catalog, version: app.getVersion() }),
      scan: reg.scan,
      pick: async ({ file }) => {
        let p = (
          await dialog.showOpenDialog(win, {
            properties: file ? ['openFile'] : ['openDirectory', 'createDirectory'],
          })
        ).filePaths[0]
        if (!p) return ''
        p = fs.realpathSync(p)
        chosen.add(p)
        if (!file) roots.add(p)
        return p
      },
      project: (p) => {
        if (!roots.has(p.root) || !p.name.trim()) throw Error('请填写项目名称并选择文件夹')
        if (
          p.root === path.parse(p.root).root ||
          p.root.toLowerCase().startsWith(dir.toLowerCase()) ||
          dir.toLowerCase().startsWith(p.root.toLowerCase() + path.sep)
        )
          throw Error('请使用独立项目目录，不允许磁盘根目录或应用数据目录')
        for (let x of s.all('select root from projects')) {
          let a = p.root.toLowerCase() + path.sep,
            b = x.root.toLowerCase() + path.sep
          if (a.startsWith(b) || b.startsWith(a)) throw Error('此目录与已有项目重叠')
        }
        let id = s.run(
          'insert into projects(name,root,goal,description,tokens,budget,currency,strategy,config) values(?,?,?,?,?,?,?,?,?)',
          p.name,
          p.root,
          p.goal || '',
          p.description || '',
          +p.tokens || 0,
          +p.budget || 0,
          p.currency || 'USD',
          p.strategy || 'BALANCED',
          JSON.stringify(p.config || {})
        ).lastInsertRowid
        s.event('项目', p.name + ' 已创建')
        return id
      },
      editProject: (p) => {
        let old = s.one('select * from projects where id=?', p.id)
        if (!old || !p.name.trim()) throw Error('项目不存在')
        if (
          context.running.size &&
          s.one("select 1 from execution_runs where status='运行' and project_id=?", p.id)
        )
          throw Error('编辑前请先暂停项目任务')
        s.run(
          'update projects set name=?,goal=?,description=?,tokens=?,budget=?,currency=?,strategy=?,config=? where id=?',
          p.name,
          p.goal,
          p.description,
          +p.tokens || 0,
          +p.budget || 0,
          p.currency,
          p.strategy,
          JSON.stringify(p.config),
          p.id
        )
        s.event('项目', p.name + ' 已更新')
        return p.id
      },
      forgetKey: async ({ id }) => {
        if (!s.one('select * from credentials_metadata where account_id=?', id)) return
        if (!(await confirm('删除保存的密钥', '此操作会关闭该账户的自动调度。'))) return
        fs.unlinkSync(path.join(dir, 'key-' + Number(id) + '.bin'))
        s.run('delete from credentials_metadata where account_id=?', id)
        s.run("update provider_accounts set auto=0,status='未验证' where id=?", id)
        s.event('安全', '已清除密钥')
      },
      folder: ({ id }) => shell.openPath(id ? s.one('select root from projects where id=?', id).root : dir),
    }
    const context = { s, api, reg, secret, confirm, win, app, chosen }
    for (const m of [
      'connect',
      'usage',
      'quota',
      'router',
      'team',
      'execute',
      'browser',
      'workflows',
      'training',
      'sync',
    ])
      require('./' + m + '.cjs')(context)
    ipcMain.handle('center', async (e, k, p = {}) => {
      if (
        e.sender !== win.webContents ||
        e.senderFrame !== win.webContents.mainFrame ||
        !Object.hasOwn(api, k)
      )
        throw Error('禁止访问')
      try {
        return await api[k](p)
      } catch (err) {
        throw Error(require('./store.cjs').scrub(err.message).slice(0, 350))
      }
    })
    s.event('系统', '本地服务启动')
    if (!testDir) reg.scan()
    await win.loadFile(path.join(__dirname, '../dist/index.html'))
    if (!testDir) {
      let sync = () => api.telemetry().catch((e) => s.event('遥测', e.message))
      setTimeout(sync, 1200)
      setInterval(sync, 300000)
      let local = s.one(
        "select a.id from provider_accounts a join tool_instances i on i.account_id=a.id where a.name='Ollama'"
      )
      if (local) api.probe({ id: local.id }).catch(() => {})
    }
    app.on('before-quit', () => {
      context.stopTraining()
      for (let control of context.running.values()) control.abort()
    })
  })
app.on('window-all-closed', () => app.quit())
