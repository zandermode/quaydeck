const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  http = require('node:http')
test('同步本机登录：命令行登录态、本地服务与网页会话', async (t) => {
  let home = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-home-'))
  for (let f of ['.codex/auth.json', '.local/share/opencode/auth.json']) {
    fs.mkdirSync(path.dirname(path.join(home, f)), { recursive: true })
    fs.writeFileSync(path.join(home, f), '{}')
  }
  let server = http
    .createServer((req, res) => res.end(JSON.stringify({ data: [{ id: 'm1' }, { id: 'm2' }] })))
    .listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  t.after(() => server.close())
  let s = require('../core/store.cjs').open(fs.mkdtempSync(path.join(os.tmpdir(), 'acc-'))),
    opened = [],
    ctx = {
      s,
      reg: require('../core/registry.cjs').registry(s),
      api: { web: async ({ id }) => opened.push(id) },
      secret: () => '',
      confirm: () => true,
      scan: () => 0,
      home,
      services: {
        Ollama: 'http://127.0.0.1:' + server.address().port + '/v1',
        'LM Studio': 'http://127.0.0.1:1/v1',
      },
      cookies: async () => [{ name: 'sessionKey', domain: '.claude.ai' }],
    }
  require('../core/connect.cjs')(ctx)
  require('../core/sync.cjs')(ctx)
  for (let name of ['Codex', 'OpenCode', 'Claude', 'Aider'])
    ctx.api.add({
      name,
      adapter: 'cli',
      exe: 'C:/' + name + '.exe',
      provider: name + ' (本机)',
      config: { args: [], codex: name === 'Codex' },
    })
  let mine = ctx.api.add({
    name: '我的 Perplexity',
    adapter: 'web',
    url: 'https://www.perplexity.ai',
    provider: 'Perplexity',
    config: { input: '#mine', submit: '#send', output: '#out' },
  })
  let account = (n, k) =>
    s.one(
      'select a.* from provider_accounts a join providers p on a.provider_id=p.id where a.name=? and p.adapter=?',
      n,
      k
    )
  let r = await ctx.sync()
  let codex = account('Codex', 'cli'),
    claude = account('Claude', 'cli'),
    ollama = account('Ollama', 'local'),
    claudeWeb = account('Claude 网页', 'web'),
    geminiWeb = account('Gemini 网页', 'web')
  for (let n of ['Codex', 'OpenCode']) {
    assert.equal(account(n, 'cli').status, '已连接')
    assert.equal(account(n, 'cli').auto, 1)
    assert.ok(
      s.one(
        "select 1 from provider_models where account_id=? and name='CLI 默认' and enabled=1",
        account(n, 'cli').id
      )
    )
  }
  for (let n of ['Claude', 'Aider']) {
    assert.equal(account(n, 'cli').status, '未验证')
    assert.equal(account(n, 'cli').auto, 0)
    assert.equal(
      s.one("select 1 from provider_models where account_id=? and name='CLI 默认'", account(n, 'cli').id),
      undefined
    )
  }
  assert.equal(ollama.status, '已连接')
  assert.equal(ollama.auto, 1)
  assert.deepEqual(
    s.all('select name from provider_models where account_id=? order by name', ollama.id).map((x) => x.name),
    ['m1', 'm2']
  )
  assert.equal(account('LM Studio', 'local'), undefined)
  assert.equal(account('ChatGPT 网页', 'web'), undefined)
  assert.equal(claudeWeb.status, '已打开')
  assert.ok(s.one("select 1 from provider_models where account_id=? and name='网页默认'", claudeWeb.id))
  assert.equal(JSON.parse(geminiWeb.config).input, 'rich-textarea .ql-editor')
  assert.equal(JSON.parse(geminiWeb.permissions).browser, true)
  assert.deepEqual(opened, [geminiWeb.id, mine])
  assert.equal(JSON.parse(account('我的 Perplexity', 'web').config).input, '#mine')
  assert.match(r.lines.join('\n'), /Claude · 未登录/)
  assert.ok(s.one("select 1 from system_events where kind='同步'"))
  let count = s.all('select id from provider_accounts').length
  await ctx.sync()
  assert.equal(s.all('select id from provider_accounts').length, count)
  assert.deepEqual(opened, [geminiWeb.id, mine, geminiWeb.id, mine])
})
