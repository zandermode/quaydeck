const test = require('node:test'),
  assert = require('node:assert/strict'),
  make = require('./usage-fixture.cjs')
const team = require('./team-fixture.cjs')
test('Mock 团队、切换、并行、修复轮次', async () => {
  let c = team(),
    n = 0,
    active = 0,
    max = 0
  c.call = async (a, p) => {
    if (!n++) throw Error('402 quota')
    active++
    max = Math.max(max, active)
    await new Promise((r) => setTimeout(r, 10))
    active--
    return {
      text: p.includes('本步 检查实现') ? 'REVISE: fix' : 'ok',
      usage: { input_tokens: 12, output_tokens: 4 },
    }
  }
  c.api.launch({ project: 1, mode: 'TEAM', goal: 'test' })
  while (c.running.size) await new Promise((r) => setTimeout(r, 10))
  let st = c.s.state()
  assert.equal(st.execution_runs[0].status, '完成')
  assert.equal(st.tasks.length, 9)
  assert.equal(max, 2)
  assert.equal(c.api.usage().total.i, 108)
  assert.ok(st.system_events.find((e) => e.kind === '切换'))
})
