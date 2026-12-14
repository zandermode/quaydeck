const fs = require('node:fs'),
  path = require('path'),
  os = require('os'),
  assert = require('node:assert/strict'),
  http = require('node:http')
let playwright
try {
  playwright = require('playwright')
} catch {
  playwright = require(
    path.join(
      os.homedir(),
      '.cache/codex-runtimes/codex-primary-runtime/dependencies/node/node_modules/playwright'
    )
  )
}
;(async () => {
  let dir = fs.mkdtempSync(path.resolve('.runtime/desktop-'))
  let server = http.createServer((req, res) => {
    if (req.url === '/v1/models') {
      res.writeHead(req.headers.authorization === 'Bearer ' + key ? 200 : 401, {
        'Content-Type': 'application/json',
      })
      return res.end(JSON.stringify({ data: [{ id: 'fixture' }] }))
    }
    res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8' })
    res.end(
      `<textarea></textarea><button onclick="document.querySelector('p').innerText=document.querySelector('textarea').value">submit</button><p></p>`
    )
  })
  let key = require('crypto').randomBytes(24).toString('hex')
  server.listen(0, '127.0.0.1')
  await require('events').once(server, 'listening')
  let url = 'http://127.0.0.1:' + server.address().port
  let app = await playwright._electron.launch({
    executablePath: path.resolve('.runtime/electron.exe'),
    args: ['.'],
    env: { ...process.env, ACC_TEST_DIR: dir },
    timeout: 25000,
  })
  try {
    let w = await app.firstWindow()
    await w.locator('h1').waitFor()
    let call = (k, p) => w.evaluate(([k, p]) => window.center.call(k, p), [k, p])
    let id = await call('add', { name: 'test', url: url + '/v1', adapter: 'openai', key })
    assert.deepEqual(await call('probe', { id }), ['fixture'])
    assert.ok(!JSON.stringify(await call('state')).includes(key))
    for (let file of fs.readdirSync(dir).filter((f) => f.startsWith('center.sqlite') || f.endsWith('.bin')))
      assert.equal(fs.readFileSync(path.join(dir, file)).includes(key), false)
    console.log('Windows safeStorage persisted and used credential, no plaintext in IPC snapshot/DB')
    await app.evaluate(({ dialog }) => {
      dialog.showMessageBox = async () => ({ response: 1 })
    })
    let users = []
    for (let i of [1, 2]) {
      let user = await call('add', {
        name: 'Web ' + i,
        url,
        adapter: 'web',
        config: { input: 'textarea', submit: 'button', output: 'p' },
        permissions: { browser: true },
      })
      users.push(user)
      await call('probe', { id: user })
    }
    let pages = app.windows().filter((p) => p.url().startsWith(url))
    assert.equal(pages.length, 2)
    await pages[0].evaluate(() => (document.cookie = 'acc_test=1'))
    assert.equal(await pages[1].evaluate(() => document.cookie), '')
    let m = (await call('state')).provider_models.find((m) => m.account_id === users[0])
    assert.equal(await call('invoke', { id: m.id, text: 'example' }), 'example')
    assert.equal((await call('usage')).total.missing, 1)
    console.log('Browser fixture: two isolated profiles, actual input and response, unknown usage')
  } finally {
    server.close()
    await app.close()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
