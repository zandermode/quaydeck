const test = require('node:test'),
  assert = require('node:assert/strict'),
  make = require('./usage-fixture.cjs')
function team() {
  let c = make()
  for (let k of ['quota', 'router', 'team']) require('../core/' + k + '.cjs')(c)
  c.s.run("insert into projects values(1,'test',?,'','',0,0,'USD','BALANCED','{}')", c.s.dir)
  for (let i = 1; i <= 2; i++) {
    c.api.add({ name: 'test' + i, adapter: 'openai', model: 'm' + i, url: 'https://example.com', auto: true })
    c.s.run("update provider_accounts set status='已连接'")
    c.s.run("update provider_models set quality=85,tags='Architecture,Debugging'")
  }
  return c
}
module.exports = team
