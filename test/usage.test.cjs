const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os')
const make = require('./usage-fixture.cjs')
test('计量去重、缓存计价、未知值', () => {
  let { api, s, record } = make()
  api.add({ adapter: 'openai', name: 'test', url: 'https://example.com', model: 'm' })
  let m = s.state().provider_models[0]
  api.model({ ...m, input: 2, output: 4, cached: 1 })
  for (let i = 0; i < 2; i++)
    record(
      m,
      { usage: { prompt_tokens: 100, completion_tokens: 20, prompt_tokens_details: { cached_tokens: 50 } } },
      { id: 'abc' }
    )
  record(m, {})
  let u = api.usage()
  assert.equal(u.total.n, 2)
  assert.equal(u.total.missing, 1)
  assert.equal(u.total.i + u.total.o, 120)
  assert.equal(u.money.find((x) => x.currency).estimated, 0.00023)
})
