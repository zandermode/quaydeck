const test = require('node:test'),
  assert = require('node:assert/strict'),
  path = require('path'),
  fs = require('fs'),
  crypto = require('crypto')
test('真实私有训练节点、密钥鉴权、模型发现、兼容调用与计量', { timeout: 120000 }, async (t) => {
  let dir = fs.mkdtempSync(path.resolve('.runtime/worker-')),
    key = crypto.randomBytes(24).toString('hex')
  let child = require('child_process').spawn('python.exe', ['-B', '-X', 'utf8', 'training/worker.py'], {
    env: { ...process.env, ACC_WORKER_DIR: dir, ACC_WORKER_PORT: '0', ACC_WORKER_KEY: key },
    windowsHide: true,
  })
  t.after(() => child.kill())
  child.stderr.on('data', (b) => console.log(b.toString().slice(-250)))
  let port = await new Promise((r) => child.stdout.once('data', (b) => r(Number(b.toString()))))
  let url = 'http://127.0.0.1:' + port + '/v1'
  assert.equal((await fetch(url + '/models')).status, 401)
  let dataset = path.join(dir, 'pairs.txt')
  fs.writeFileSync(dataset, 'color? blue\n'.repeat(18))
  let s = require('../core/store.cjs').open(dir),
    ctx = {
      s,
      reg: require('../core/registry.cjs').registry(s),
      api: {},
      chosen: new Set([dataset]),
      confirm: async () => true,
      secret: () => key,
    }
  for (let k of ['connect', 'usage', 'training']) require('../core/' + k + '.cjs')(ctx)
  let { api } = ctx,
    account = api.add({ name: 'ACC Training', url, adapter: 'openai' })
  let id = await api.train({
    name: 'private',
    engine: 'worker',
    dataset,
    account,
    model: 'tiny',
    rank: 4,
    steps: 60,
    length: 64,
    lr: 0.004,
    batch: 4,
    epochs: 1,
  })
  let r
  do {
    await new Promise((r) => setTimeout(r, 1000))
    r = s.state().training_runs[0]
  } while (['运行', '远程运行'].includes(r.status))
  console.log('db', dir, r.status, r.tokens, r.output, r.error)
  assert.equal(r.status, '完成')
  let ms = await api.probe({ id: account })
  assert.ok(ms.includes(r.output))
  let response = await api.invoke({ id: s.state().provider_models[0].id, text: 'color?' })
  let stats = api.usage().total
  console.log(response, stats)
  assert.match(response, /blue/)
  assert.equal(stats.i, 7)
  assert.equal(stats.o, 6)
})
