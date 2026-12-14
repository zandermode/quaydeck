const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('fs'),
  os = require('os')
function make() {
  let s = require('../core/store.cjs').open(fs.mkdtempSync(os.tmpdir() + '/acc-')),
    ctx = {
      s,
      reg: require('../core/registry.cjs').registry(s),
      api: {},
      secret: () => '',
      confirm: async () => true,
    }
  for (let name of ['connect', 'usage']) require('../core/' + name + '.cjs')(ctx)
  return ctx
}
module.exports = make
