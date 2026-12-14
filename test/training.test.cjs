const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  path = require('path')
test('真实 PyTorch 手动训练、指令 LoRA 微调、模型推理、NumPy 训练', { timeout: 150000 }, async () => {
  const dir = fs.mkdtempSync(path.resolve('.runtime/train-')),
    dataset = path.join(dir, 'pairs.txt')
  fs.writeFileSync(dataset, 'color? blue\n'.repeat(16))
  let s = require('../core/store.cjs').open(dir)
  let ctx = { s, api: {}, chosen: new Set([dataset, dir]), confirm: async () => true }
  ctx.reg = require('../core/registry.cjs').registry(s)
  ctx.secret = () => ''
  require('../core/connect.cjs')(ctx)
  require('../core/usage.cjs')(ctx)
  require('../core/team.cjs')(ctx)
  require('../core/training.cjs')(ctx)
  s.run("insert into projects values(1,'train',?,'','',0,0,'USD','BALANCED','{}')", dir)
  let { api } = ctx
  let c = {
    name: 'QA',
    project: 1,
    dataset,
    out: dir,
    engine: 'tiny',
    device: 'cpu',
    steps: 60,
    length: 64,
    batch: 4,
    rank: 4,
    epochs: 1,
    lr: 0.004,
  }
  console.log('DB', dir, await api.environment({}))
  let wait = async (id) => {
    let r
    do {
      await new Promise((r) => setTimeout(r, 200))
      r = s.one('select * from training_runs where id=?', id)
    } while (!r || r.status === '运行')
    console.log(r.id, r.status, r.step, r.loss, r.tokens, r.error)
    assert.equal(r.status, '完成')
    return r
  }
  let id = await api.train(c),
    base = (await wait(id)).output
  let metrics = api.trainMetrics({ id })
  console.log(metrics[0], metrics.at(-1))
  assert.ok(metrics[0].loss > metrics.at(-1).loss)
  let q = await api.predict({ id, text: 'color?' })
  console.log(q)
  assert.match(q.text, /blue/)
  ctx.chosen.add(base)
  api.profile({ ...c, engine: 'lora', base, steps: 8, lr: 0.001 })
  api.launch({ project: 1, mode: 'SINGLE', goal: '请帮我微调模型' })
  while (ctx.running.size) await new Promise((r) => setTimeout(r, 100))
  assert.equal(s.state().execution_runs[0].status, '完成')
  let adapter = await wait(2)
  let registered = await api.registerTraining({ id: 2 })
  assert.equal(ctx.account(registered).status, '已连接')
  assert.ok(fs.existsSync(path.join(adapter.output, 'adapter.pt')))
  await wait(await api.train({ ...c, engine: 'numpy' }))
})
