const fs = require('node:fs'),
  path = require('node:path'),
  assert = require('node:assert/strict')
const dir = fs.mkdtempSync(path.resolve('.runtime/ollama-'))
const s = require('../core/store.cjs').open(dir)
const ctx = { s, reg: require('../core/registry.cjs').registry(s), api: {}, secret: () => '' }
for (let k of ['connect', 'usage', 'quota', 'router', 'team']) require('../core/' + k + '.cjs')(ctx)
;(async () => {
  let id = ctx.api.add({
    name: 'Ollama local',
    adapter: 'local',
    auto: true,
    url: 'http://127.0.0.1:11434/v1',
  })
  let list = await ctx.api.probe({ id })
  console.log(dir, list)
  let m = s.state().provider_models.find((m) => m.name === (process.argv[2] || 'qwen2.5:0.5b'))
  assert.ok(m)
  ctx.api.model({ ...m, quality: 45, input: 0, cached: 0, output: 0, tags: 'Writing' })
  s.run(
    "insert into projects values(1,'Local',?,'','',5000,0,'USD','BALANCED',?)",
    dir,
    JSON.stringify({ models: [m.id] })
  )
  let run = ctx.api.launch({
    project: 1,
    goal: 'Say hello in one short sentence in English.',
    mode: 'SINGLE',
    config: { output: 48 },
  })
  while (ctx.running.size) await new Promise((r) => setTimeout(r, 100))
  let st = s.state(),
    u = ctx.api.usage()
  console.log(st.execution_runs[0].status, st.execution_runs[0].result, st.tasks[0].error, u.total)
  assert.equal(st.execution_runs[0].status, '完成')
  assert.ok(u.total.i > 0 && u.total.o > 0)
})()
