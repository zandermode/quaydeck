const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path')
const team = require('./team-fixture.cjs')
const wait = async (c) => {
  while (c.running.size) await new Promise((r) => setTimeout(r, 15))
}
test('重启将未确认操作隔离，保留完成结果', () => {
  let c = team()
  c.s.run("insert into execution_runs(id,project_id,status) values(1,1,'运行')")
  c.s.run("insert into tasks(run_id,status,result) values(1,'完成','ok'),(1,'执行中',NULL)")
  c.s.db.close()
  let s = require('../core/store.cjs').open(c.s.dir)
  assert.equal(s.state().tasks[0].status, '需核实')
  assert.equal(s.state().tasks[1].result, 'ok')
  assert.equal(s.state().execution_runs[0].status, '暂停')
})
test('超时、预算、轮次限制和恢复', async () => {
  let c = team(),
    calls = 0
  c.call = async (a, p, m, max, signal) => {
    calls++
    return require('timers/promises').setTimeout(3000, null, { signal })
  }
  let id = c.api.launch({ project: 1, mode: 'SINGLE', goal: 'timeout', config: { timeout: 1 } })
  await wait(c)
  assert.equal(c.s.state().execution_runs[0].status, '暂停')
  c.call = async () => ({ text: 'done', usage: { input_tokens: 1, output_tokens: 1 } })
  c.api.control({ id, status: '运行' })
  await wait(c)
  assert.equal(c.s.state().execution_runs[0].status, '完成')
  c.call = async () => {
    calls++
    return { text: 'REVISE: no', usage: { input_tokens: 1, output_tokens: 1 } }
  }
  c.api.launch({ project: 1, mode: 'REVIEW', goal: 'loop', config: { max_rounds: 2 } })
  await wait(c)
  assert.equal(c.s.state().execution_runs[0].status, '暂停')
  assert.equal(calls, 5)
  c.api.launch({ project: 1, mode: 'SINGLE', goal: 'budget', config: { max_tokens: 2 } })
  await wait(c)
  assert.match(c.s.state().tasks[0].error, /预算/)
  assert.equal(calls, 5)
})
test('禁止读取凭据、链接和项目外文件', () => {
  let { resolve } = require('../core/execute.cjs'),
    dir = fs.mkdtempSync(path.resolve('.runtime/safe-'))
  for (let f of [
    '../no',
    'C:\\Users',
    'sub/.env',
    '.git/config',
    'login:ads',
    'a/../../b',
    'test.pem',
    'NUL.txt',
  ])
    assert.throws(() => resolve(dir, f))
  fs.linkSync(
    (fs.writeFileSync(path.join(dir, 'credentials.txt'), 'test'), path.join(dir, 'credentials.txt')),
    path.join(dir, 'readme.md')
  )
  assert.throws(() => resolve(dir, 'readme.md'))
  assert.ok(!require('../core/store.cjs').scrub('Bearer sk-test_123').includes('test_123'))
})
test('真实 stdio 与 MCP 本地夹具', async () => {
  let c = team()
  let fixture =
    "require('readline').createInterface({input:process.stdin}).on('line',line=>{const {id,method}=JSON.parse(line);if(id)console.log(JSON.stringify({id,result:method==='tools/list'?{tools:[{name:'sum'}]}:method==='tools/call'?{content:[{text:'5'}]}:{}}))})"
  let id = c.api.add({
    name: 'localMCP',
    adapter: 'mcp',
    exe: process.execPath,
    config: { args: ['-e', fixture] },
  })
  assert.deepEqual(await c.api.probe({ id }), ['sum'])
  let r = await c.api.invoke({
    id: c.s.one('select id from provider_models where account_id=?', id).id,
    text: '{}',
  })
  assert.match(r, /5/)
})
test('同一个项目并发请求不会越过预算预留', async () => {
  let c = team(),
    n = 0
  c.s.run('update projects set tokens=1050')
  c.call = async () => {
    n++
    await new Promise((r) => setTimeout(r, 100))
    return { text: 'ok', usage: { input_tokens: 20, output_tokens: 10 } }
  }
  c.api.launch({ project: 1, mode: 'COMPETITION', goal: 'a' })
  await wait(c)
  assert.equal(n, 1)
  assert.equal(c.s.state().execution_runs[0].status, '暂停')
})
test('人工补充仅进入后续调用，纯文本缓存不重复扣费', async () => {
  let c = team(),
    inputs = []
  c.call = async (a, p) => {
    inputs.push(p)
    await new Promise((r) => setTimeout(r, 35))
    return { text: 'done', usage: { input_tokens: 1, output_tokens: 1 } }
  }
  let id = c.api.launch({ project: 1, mode: 'SINGLE', goal: 'task', config: { reuse: true } })
  c.api.steer({ id, text: 'change' })
  await wait(c)
  assert.equal(inputs.length, 2)
  assert.match(inputs[1], /change/)
  c.api.launch({ project: 1, mode: 'SINGLE', goal: 'task', config: { reuse: true } })
  await wait(c)
  assert.equal(inputs.length, 2)
  assert.equal(c.api.usage().total.calls, 2)
})
