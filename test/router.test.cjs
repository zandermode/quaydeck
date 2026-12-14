const test = require('node:test'),
  assert = require('node:assert/strict'),
  make = require('./usage-fixture.cjs')
test('质量门槛、免费优先、额度与预算', () => {
  let ctx = make()
  for (let k of ['quota', 'router']) require('../core/' + k + '.cjs')(ctx)
  for (let i = 1; i <= 3; i++) {
    ctx.api.add({ adapter: 'openai', name: 't' + i, url: 'https://example.com', auto: true, model: 'm' + i })
    ctx.s.run("update provider_accounts set status='已连接'")
    ctx.api.model({
      ...ctx.s.state().provider_models.at(-1),
      tags: 'Architecture',
      quality: i * 30,
      input: i,
      output: i,
      cached: i,
    })
  }
  let p = { id: 1, config: '{}', strategy: 'COST_FIRST', currency: 'USD' },
    choose = (skill = 'Architecture') => ctx.rank(p, { agent_id: 2, skill }, 'hello').candidates[0]?.m.id
  assert.equal(choose(), 3)
  ctx.api.quota({ id: 3, type: '免费', unit: '请求', remaining: 0, free: true })
  assert.equal(choose(), undefined)
  p.strategy = 'FREE_QUOTA_FIRST'
  ctx.api.quota({ id: 1, type: '免费', unit: '请求', remaining: 15, free: true })
  assert.equal(choose('Writing'), 1)
  p.tokens = 50
  assert.throws(() => choose(), /预算/)
})
