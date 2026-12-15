const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
test('v2 数据库迁移保留账户、模型和密钥元数据，允许相同 exe 的不同入口', () => {
  let dir = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-v2-')),
    db = new (require('node:sqlite').DatabaseSync)(path.join(dir, 'center.sqlite'))
  db.exec(fs.readFileSync(path.join(__dirname, '../migrations/001.sql'), 'utf8'))
  db.exec(fs.readFileSync(path.join(__dirname, '../migrations/002.sql'), 'utf8'))
  db.prepare("insert into provider_adapters values('cli','{}')").run()
  db.prepare("insert into providers(id,name,adapter) values(1,'Node CLI','cli')").run()
  db.prepare("insert into provider_accounts(provider_id,name,status,auto) values(1,'first','已连接',1)").run()
  db.prepare("insert into provider_accounts(provider_id,name) values(1,'second')").run()
  db.prepare('insert into tool_instances(account_id,path) values(1,?)').run('C:/first.exe')
  db.prepare('insert into tool_instances(account_id,path) values(2,?)').run('C:/node.exe')
  db.prepare("insert into provider_models(account_id,name,enabled) values(1,'Auto',1)").run()
  db.close()
  let s = require('../core/store.cjs').open(dir)
  assert.equal(s.one('pragma user_version').user_version, 3)
  assert.equal(s.one('select count(*) n from provider_accounts').n, 2)
  assert.equal(s.one('select count(*) n from provider_models').n, 1)
  assert.equal(s.one('select auto from provider_accounts where id=1').auto, 1)
  s.run('update tool_instances set path=?,entry=? where account_id=1', 'C:/node.exe', 'C:/other.js')
  s.run('update tool_instances set path=?,entry=? where account_id=2', 'C:/node.exe', 'C:/cli.js')
  assert.equal(s.one('select count(*) n from tool_instances where path=?', 'C:/node.exe').n, 2)
  s.run("insert into providers(id,name,adapter) values(2,'Other CLI','cli')")
  s.run('insert into provider_accounts(id,provider_id,name) values(3,2,?)', 'third')
  assert.throws(
    () =>
      s.run('insert into tool_instances(account_id,path,entry) values(3,?,?)', 'C:/NODE.EXE', 'C:/CLI.JS'),
    /UNIQUE/
  )
  s.db.close()
  fs.rmSync(dir, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})
