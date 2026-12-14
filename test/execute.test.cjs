const test = require('node:test'),
  assert = require('node:assert/strict'),
  team = require('./team-fixture.cjs'),
  fs = require('fs'),
  path = require('path')
test('真实文件、回滚、Node 测试、权限与越界', async () => {
  let c = team()
  require('../core/execute.cjs')(c)
  let p = c.s.state().projects[0]
  c.s.run('insert into execution_runs(id,project_id) values(1,1)')
  c.s.run('insert into tasks(id,run_id) values(1,1)')
  let call = (a, perm) => c.tool(p, { id: 1 }, a, AbortSignal.timeout(8000), perm)
  await assert.rejects(call({ type: 'Read', path: '../x' }), /拒绝/)
  await assert.rejects(call({ type: 'File', path: 'x', content: 'a' }, {}), /授权/)
  await assert.rejects(call({ type: 'Terminal', value: 'powershell' }), /允许/)
  await call({ type: 'File', path: 'go.test.cjs', content: "require('node:test')('ok',()=>{})" })
  let id = c.s.state().execution_logs[0].id
  assert.match(c.api.change({ id }).after, /node:test/)
  assert.match(await call({ type: 'Terminal', value: 'node', args: ['--test', 'go.test.cjs'] }), /pass 1/)
  await c.api.rollback({ id })
  assert.equal(fs.existsSync(path.join(p.root, 'go.test.cjs')), false)
})
