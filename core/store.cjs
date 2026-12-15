const { DatabaseSync } = require('node:sqlite'),
  fs = require('node:fs'),
  path = require('node:path')
const roles = [
  '项目经理|Project Manager|Reasoning',
  '架构师|Architect|Architecture',
  '研究员|Researcher|Research',
  '开发工程师|Developer|Coding',
  '前端工程师|Frontend Engineer|Coding',
  '后端工程师|Backend Engineer|Coding',
  '数据库工程师|Database Engineer|Coding',
  '测试工程师|Tester|Testing',
  '审查员|Reviewer|Debugging',
  '安全审计员|Security Auditor|Debugging',
  '文档工程师|Documentation Writer|Writing',
]
function scrub(s) {
  return String(s ?? '')
    .replace(/(?:Bearer\s+|sk-|AIza|ghp_|github_pat_)[\w.\-]+/gi, '[已隐藏]')
    .replace(
      /(["']?(?:api[_-]?key|password|cookie|secret|authorization|access_token)["']?\s*[:=]\s*)[^\n]+/gi,
      '$1[已隐藏]'
    )
}
function open(dir, notify = () => {}) {
  fs.mkdirSync(dir, { recursive: true })
  const db = new DatabaseSync(path.join(dir, 'center.sqlite'))
  const run = (s, ...p) => db.prepare(s).run(...p),
    all = (s, ...p) => db.prepare(s).all(...p),
    one = (s, ...p) => db.prepare(s).get(...p)
  const tx = (f) => {
    db.exec('BEGIN IMMEDIATE')
    try {
      let v = f()
      db.exec('COMMIT')
      return v
    } catch (e) {
      db.exec('ROLLBACK')
      throw e
    }
  }
  db.exec('PRAGMA foreign_keys=ON;PRAGMA journal_mode=WAL;PRAGMA busy_timeout=3000')
  if (!one('pragma user_version').user_version)
    tx(() => {
      db.exec(fs.readFileSync(path.join(__dirname, '../migrations/001.sql'), 'utf8'))
      roles.forEach((s, i) => {
        let [name, role, skill] = s.split('|')
        run('insert into agents values(?,?,?)', i + 1, name, role)
        run('insert into agent_capabilities values(?,?)', i + 1, skill)
      })
    })
  if (one('pragma user_version').user_version === 1)
    tx(() => db.exec(fs.readFileSync(path.join(__dirname, '../migrations/002.sql'), 'utf8')))
  if (one('pragma user_version').user_version === 2)
    tx(() => db.exec(fs.readFileSync(path.join(__dirname, '../migrations/003.sql'), 'utf8')))
  function event(kind, msg, id = null) {
    run(
      'insert into system_events(time,kind,message,task_id) values(?,?,?,?)',
      Date.now(),
      kind,
      scrub(msg).slice(0, 500),
      id
    )
    notify()
  }
  run("update execution_runs set status='暂停' where status='运行'")
  run(
    "update tasks set status='需核实',error='上次执行中断，请确认是否已产生副作用' where status in ('执行中','审批中')"
  )
  function state() {
    let result = { dir }
    for (let t of 'providers provider_accounts provider_models pricing_rules tool_instances projects agents agent_capabilities agent_assignments project_members task_dependencies workflows workflow_nodes workflow_edges plugin_registry training_profiles'.split(
      ' '
    ))
      result[t] = all('select * from ' + t)
    for (let t of 'tasks execution_runs execution_logs system_events quota_snapshots credit_claim_records training_runs'.split(
      ' '
    ))
      result[t] = all('select * from ' + t + ' order by id desc limit 500')
    result.keys = all('select account_id from credentials_metadata').map((x) => x.account_id)
    return result
  }
  return { dir, db, all, one, run, tx, event, state }
}
module.exports = { open, scrub }
