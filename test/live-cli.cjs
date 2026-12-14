const fs = require('fs'),
  os = require('os')
const s = require('../core/store.cjs').open(fs.mkdtempSync(os.tmpdir() + '/acc-live-'))
const ctx = {
  api: {},
  s,
  reg: require('../core/registry.cjs').registry(s),
  confirm: async () => true,
  secret: () => '',
}
for (let k of ['connect', 'usage']) require('../core/' + k + '.cjs')(ctx)
ctx.reg.scan()
;(async () => {
  let id = s.one("select id from provider_accounts where name='Codex'").id
  console.log(await ctx.api.probe({ id }))
  let m = s.one('select * from provider_models where account_id=?', id)
  let text = await ctx.api.invoke({
    id: m.id,
    text: 'Reply with exactly ACC_OK. Do not use tools or inspect any files.',
  })
  console.log(text.slice(0, 80), ctx.api.usage().total, s.dir)
})()
