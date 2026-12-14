const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os'),
  http = require('http')
test('Mock 兼容 API、Anthropic、Gemini、HTTP 协议和真实子进程', async (t) => {
  let server = http
    .createServer((req, res) =>
      res.end(
        JSON.stringify(
          req.url.includes('generateContent')
            ? { candidates: [{ content: { parts: [{ text: 'g' }] } }] }
            : req.url === '/messages'
              ? { content: [{ text: 'a' }] }
              : req.url === '/models'
                ? { data: [{ id: 'model' }] }
                : { choices: [{ message: { content: 'o' } }], text: 'h' }
        )
      )
    )
    .listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  t.after(() => server.close())
  let s = require('../core/store.cjs').open(fs.mkdtempSync(os.tmpdir() + '/acc-')),
    ctx = {
      s,
      reg: require('../core/registry.cjs').registry(s),
      api: {},
      secret: () => '',
      confirm: () => true,
    }
  require('../core/connect.cjs')(ctx)
  for (let [adapter, x] of Object.entries({
    openai: 'o',
    anthropic: 'a',
    gemini: 'g',
    http: 'h',
    cli: 'c',
  })) {
    let id = ctx.api.add({
      name: adapter,
      adapter,
      url: 'http://127.0.0.1:' + server.address().port,
      exe: adapter === 'cli' ? process.execPath : null,
      config: { args: ['-e', 'console.log("c")'] },
    })
    await ctx.api.probe({ id })
    assert.equal((await ctx.call(ctx.account(id), 'hi', 'model', 20)).text, x)
  }
  assert.throws(() => require('../core/connect.cjs').urlCheck('http://example.com'))
})
