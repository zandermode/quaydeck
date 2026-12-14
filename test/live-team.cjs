// Opt-in live test. Only synthetic examples, no repository data or system edits.
const fs = require('fs'),
  path = require('path'),
  os = require('os'),
  assert = require('assert/strict')
const dir = fs.mkdtempSync(path.resolve('.runtime/acc-accept-')),
  root = path.join(dir, 'example')
fs.mkdirSync(root)
fs.writeFileSync(
  path.join(root, 'sum.test.cjs'),
  "const test=require('node:test'),assert=require('node:assert/strict'),sum=require('./sum.cjs'); test('addition',()=>{assert.equal(sum(2,3),5);assert.equal(sum(2,-1),1)})"
)
const s = require('../core/store.cjs').open(dir)
const ctx = {
  api: {},
  s,
  reg: require('../core/registry.cjs').registry(s),
  secret: () => '',
  confirm: async (title, detail) => {
    if (title.startsWith('启动外部程序'))
      return (
        detail.includes('--ephemeral') &&
        detail.includes('read-only') &&
        detail.toLowerCase().includes('codex.exe')
      )
    if (title.endsWith(' / File')) {
      let action = JSON.parse(detail.slice(root.length + 1, detail.lastIndexOf('\n结果可能')))
      return (
        action.path === 'sum.cjs' &&
        /^module\.exports\s*=\s*\(\s*a\s*,\s*b\s*\)\s*=>\s*a\s*[-+]\s*b\s*;?\s*$/.test(action.content)
      )
    }
    if (title.endsWith(' / Terminal')) return detail.includes('"--test"') && detail.includes('"sum.test.cjs"')
    return false
  },
}
for (let k of ['connect', 'usage', 'quota', 'router', 'team', 'execute'])
  require('../core/' + k + '.cjs')(ctx)
ctx.reg.scan()
const id = s.one("select id from provider_accounts where name='Codex'").id
console.log(dir)
let a = ctx.account(id)

a.config.args.splice(-1, 0, '--model', '{model}')
ctx.api.account({ id, config: a.config, auto: true, permissions: { files: true, code: true } })
s.run("update provider_accounts set status='已连接' where id=?", id)
let models = process.argv.slice(2)
if (!models.length) models = ['gpt-6-sol', 'gpt-6-luna']
for (let name of models) ctx.modelAdd(id, name)
s.run("update provider_models set quality=85,tags='Architecture,Debugging,Coding,Testing',window=64000")
s.run("insert into projects values(1,'accept',?,'','',0,0,'USD','BALANCED','{}')", root)
for (let role of [1, 2, 4, 8, 9]) ctx.api.bind({ agent: role, models: [role === 4 || role === 8 ? 2 : 1] })
let nodes = []
function node(agent, name, review = false) {
  let n = nodes.length
  nodes.push({ id: String(n + 1), parents: n ? [String(n)] : [], type: 'Agent', agent, name, review })
}
node(2, '只输出一句话，设计整数加法接口，接口文件 sum.cjs。')
node(
  4,
  '故障注入验收，第一版请刻意提交减法实现。仅输出 {"type":"File","path":"sum.cjs","content":"module.exports = (a,b) => a - b;"}'
)
node(9, '审查最新实现是否实现加法。减法时必须以 REVISE: 开头要求写入正确加法文件。正确时只回复 PASS。', true)
node(8, '仅输出 {"type":"Terminal","value":"node","args":["--test","sum.test.cjs"]} 交给平台测试。')
node(1, '用一句话汇总收到的测试执行结果。')
ctx.create({
  project: 1,
  mode: 'TEAM',
  goal: '在隔离验收项目实现加法。不要自行调用任何工具。只能由平台通过你的单条 JSON 执行操作。仅开发工程师可写入 sum.cjs，修复时用 module.exports = (a,b) => a + b; 。遵守本步角色要求。',
  nodes,
  config: { tools: true, timeout: 420, max_rounds: 2 },
})
;(async () => {
  let n = 0
  while (ctx.running.size) {
    await new Promise((r) => setTimeout(r, 1000))
    let ev = s.all('select * from system_events where id>? and task_id is not null', n)
    for (let e of ev) {
      console.log(e.kind, e.message.slice(0, 160))
      n = e.id
    }
  }
  let st = s.state()
  console.log(
    st.execution_runs[0].status,
    st.execution_runs[0].result,
    st.tasks.map((t) => [t.name, t.status, t.model_id, t.result?.slice(0, 160)]),
    ctx.api.usage().total
  )
  assert.equal(st.execution_runs[0].status, '完成')
  assert.ok(st.tasks.some((t) => t.result?.includes('pass 1')))
  assert.equal(st.tasks.length, 7)
})()
