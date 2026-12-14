const { BrowserWindow, session, dialog } = require('electron'),
  { urlCheck } = require('./connect.cjs'),
  path = require('path'),
  fs = require('fs')
module.exports = (ctx) => {
  let windows = new Map()
  async function open(a) {
    urlCheck(a.url)
    let win = windows.get(a.id)
    if (win && !win.isDestroyed()) {
      win.show()
      return win
    }
    let profile = session.fromPartition('persist:account-' + a.id)
    profile.setPermissionRequestHandler((wc, p, cb) => cb(false))
    profile.on('will-download', (e) => e.preventDefault())
    win = new BrowserWindow({
      width: 1100,
      height: 800,
      title: a.name,
      webPreferences: { session: profile, sandbox: true, nodeIntegration: false, contextIsolation: true },
    })
    windows.set(a.id, win)
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.webContents.on('will-navigate', (e, u) => {
      if (!/^https?:/.test(u)) e.preventDefault()
    })
    await win.loadURL(a.url)
    return win
  }
  ctx.sessionRequest = async (id, target, post, headers) => {
    let profile = session.fromPartition('persist:account-' + id)
    let res = await profile.fetch(target, {
      method: post ? 'POST' : 'GET',
      body: post ? '{}' : undefined,
      credentials: 'include',
      redirect: 'error',
      headers: { ...headers, 'Content-Type': 'application/json' },
    })
    let body = await res.json().catch(() => null)
    if (!res.ok || !body?.success) throw Error(body?.message || '请先手动登录并完成验证')
    return body
  }
  ctx.api.web = async ({ id, shot }) => {
    let a = ctx.account(id)
    if (!['web', 'newapi'].includes(a.adapter)) throw Error('请选择网页账户')
    let w = await open(a)
    if (shot) {
      let p = await dialog.showSaveDialog(w, { defaultPath: 'capture.png' })
      if (p.filePath) fs.writeFileSync(p.filePath, (await w.webContents.capturePage()).toPNG())
    }
  }
  ctx.browser = async (a, prompt, signal) => {
    let w = await open(a),
      web = w.webContents,
      c = a.config
    if (prompt === null) return c.input && c.output && c.submit ? [c.model || '网页默认'] : []
    if (!a.permissions.browser || !c.input || !c.output || !c.submit)
      throw Error('需要浏览器授权及输入、发送、输出选择器')
    if (!(await ctx.confirm('发送到网页 · ' + a.name, prompt))) throw Error('已拒绝')
    let code = (fn, ...args) => {
      signal.throwIfAborted()
      if (new URL(web.getURL()).origin !== new URL(a.url).origin) throw Error('跨域或登录验证，请人工接管')
      return web.executeJavaScript('(' + fn.toString() + ')(...' + JSON.stringify(args) + ')')
    }
    function read(selector) {
      if (
        document.querySelector(
          'input[type=password],input[autocomplete=one-time-code],iframe[src*=captcha],iframe[src*=challenges]'
        ) ||
        /验证码|确认支付|verify you are human|enter verification code/i.test(
          document.body.innerText.slice(-2000)
        )
      )
        throw Error('需要人工验证')
      return [...document.querySelectorAll(selector)].at(-1)?.innerText || ''
    }
    let old = await code(read, c.output)
    await code(
      (input, submit, text) => {
        let el = document.querySelector(input),
          btn = document.querySelector(submit)
        if (!el || !btn) throw Error('找不到输入或发送控件')
        if (el.isContentEditable) el.textContent = text
        else Object.getOwnPropertyDescriptor(Object.getPrototypeOf(el), 'value').set.call(el, text)
        el.dispatchEvent(new Event('input', { bubbles: true }))
        btn.click()
      },
      c.input,
      c.submit,
      prompt
    )
    let prev = '',
      stable = 0
    while (!signal.aborted) {
      await new Promise((r) => setTimeout(r, 800))
      let text = await code(read, c.output)
      stable = text && text !== old && text === prev ? stable + 1 : 0
      prev = text
      if (stable >= 3) return { text }
    }
    throw Error('网页响应超时，请人工核实')
  }
}
