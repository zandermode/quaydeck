const test = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os')
test('迁移、事务回滚和事件持久化', () => {
  let dir = fs.mkdtempSync(os.tmpdir() + '/acc-'),
    s = require('../core/store.cjs').open(dir)
  assert.equal(s.state().agents.length, 11)
  assert.throws(() =>
    s.tx(() => {
      s.event('x', 'y')
      throw Error()
    })
  )
  s.event('启动', 'ok')
  s.db.close()
  s = require('../core/store.cjs').open(dir)
  assert.equal(s.state().system_events.length, 1)
  s.db.close()
})
