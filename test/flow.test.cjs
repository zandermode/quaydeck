const test = require('node:test'),
  assert = require('node:assert/strict'),
  team = require('./team-fixture.cjs')
test('工作流分支、图去环、持久化和插件', async () => {
  let c = team()
  require('../core/workflows.cjs')(c)
  let nodes = ['Start', 'Condition', 'Merge', 'Merge', 'End'].map((type, i) => ({
    type,
    id: String(i),
    name: 'hello',
    parents: [[], ['0'], ['1'], ['1'], ['2', '3']][i],
    branches: i === 2 ? { 1: 'true' } : i === 3 ? { 1: 'false' } : {},
  }))
  let id = c.api.save({ project: 1, name: 'hello', nodes })
  c.api.flow({ id })
  while (c.running.size) await new Promise((r) => setTimeout(r, 5))
  assert.equal(c.s.state().tasks.filter((t) => t.status === '跳过').length, 1)
  nodes[0].parents = ['4']
  assert.throws(() => c.api.save({ id, project: 1, name: 'cycle', nodes }), /循环/)
  c.api.plugin({ adapter: 'http', name: 'self', config: { input: 'q' }, url: 'https://example.org' })
  assert.equal(c.s.state().plugin_registry.length, 1)
})
