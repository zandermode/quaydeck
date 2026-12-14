// Only starts a fresh, loopback-only instance of the checksum-pinned New API build.
const fs = require('fs'),
  path = require('path'),
  crypto = require('crypto'),
  assert = require('assert/strict'),
  events = require('events')
;(async () => {
  const bin = path.resolve('.runtime/official.exe')
  assert.equal(
    crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'),
    '9971be7b60c1bdbc829106be0a33a1da2096b8bceb21489841c4fc8b07724559'
  )
  const dir = fs.mkdtempSync(path.resolve('.runtime/newapi-'))
  let server = require('net').createServer().listen(0, '127.0.0.1')
  await events.once(server, 'listening')
  const port = String(server.address().port),
    url = 'http://127.0.0.1:' + port
  server.close()
  let child = require('child_process').spawn(bin, [], {
    cwd: dir,
    env: {
      PATH: process.env.PATH,
      SystemRoot: process.env.SystemRoot,
      USERPROFILE: process.env.USERPROFILE,
      TEMP: dir,
      TMP: dir,
      HOST: '127.0.0.1',
      PORT: port,
      SQLITE_PATH: path.join(dir, 'sandbox.db'),
    },
    windowsHide: true,
    stdio: 'ignore',
  })
  try {
    let token = '',
      uid = ''
    async function request(route, body, method = body ? 'POST' : 'GET') {
      let res = await fetch(url + route, {
        method,
        redirect: 'error',
        headers: {
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
          'Content-Type': 'application/json',
          'New-Api-User': String(uid),
        },
        body: body ? JSON.stringify(body) : undefined,
      })

      let data = await res.json()
      if (!data.success) throw Error(route + ' ' + res.status + ' ' + data.message)
      return data
    }
    for (let i = 0; i < 50; i++) {
      try {
        await request('/api/setup')
        break
      } catch {
        await new Promise((r) => setTimeout(r, 300))
      }
    }
    const password = crypto.randomBytes(18).toString('hex') + '-Qx2',
      username = 'LocalTest'
    await request('/api/setup', {
      username,
      password,
      confirmPassword: password,
      SelfUseModeEnabled: true,
      DemoSiteEnabled: false,
    })
    let login = await request('/api/user/login', { username, password })
    token = login.data.access_token
    uid = login.data.user.id
    await request('/api/option/', { key: 'checkin_setting.enabled', value: 'true' }, 'PUT')
    let s = require('../core/store.cjs').open(dir),
      ctx = { s, reg: require('../core/registry.cjs').registry(s), api: {}, secret: () => token }
    for (let k of ['connect', 'quota']) require('../core/' + k + '.cjs')(ctx)
    let id = ctx.api.add({ name: 'New API 本地验收', adapter: 'newapi', url, config: { userId: uid } })
    let pre = await ctx.api.verify({ id })
    console.log(dir, 'Before', pre)
    let result = await ctx.api.claim({ id })
    console.log(result, s.state().credit_claim_records[0], ctx.current()[0])
    assert.equal(result, '已到账')
    assert.equal(ctx.current()[0].remaining_quota - pre.b, s.state().credit_claim_records[0].amount)
    assert.equal(await ctx.api.claim({ id }), '已到账')
    assert.equal(s.state().credit_claim_records.length, 1)
  } finally {
    child.kill()
  }
})().catch((e) => {
  console.error(e)
  process.exitCode = 1
})
