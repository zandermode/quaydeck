const test = require('node:test'),
  assert = require('node:assert/strict'),
  make = require('./usage-fixture.cjs')
test('Mock 官方签到，验证增量，重复领取保护', async (t) => {
  let n = 0,
    server = require('http')
      .createServer((req, res) => {
        if (req.method === 'POST') n++
        res.end(
          JSON.stringify({
            success: true,
            data: { quota: 100 + n * 5, enabled: true, stats: { checked_in_today: !!n }, quota_awarded: 5 },
          })
        )
      })
      .listen(0, '127.0.0.1')
  await new Promise((r) => server.once('listening', r))
  t.after(() => server.close())
  let ctx = make()
  require('../core/quota.cjs')(ctx)
  let id = ctx.api.add({ name: 'test', adapter: 'newapi', url: 'http://127.0.0.1:' + server.address().port })
  for (let i = 0; i < 2; i++) assert.equal(await ctx.api.claim({ id }), '已到账')
  assert.equal(n, 1)
  assert.equal(ctx.s.state().credit_claim_records[0].amount, 5)
  assert.equal(ctx.current()[0].free, 0)
})
