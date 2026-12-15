const { test } = require('node:test'),
  assert = require('node:assert/strict'),
  fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path'),
  { parseCli } = require('../core/connect.cjs')
test('CLI JSON 与 JSONL 结果统一提取回答和用量', () => {
  assert.deepEqual(
    parseCli(JSON.stringify({ result: 'q', usage: { input_tokens: 3, output_tokens: 2 } }), {
      format: 'qoder',
    }),
    { text: 'q', usage: { input_tokens: 3, output_tokens: 2 }, source: 'CLI_USAGE' }
  )
  assert.deepEqual(
    parseCli(
      JSON.stringify({
        status: 'succeeded',
        output: 'm',
        usage: { inputTokens: 4, outputTokens: 2, cachedInputTokens: 1 },
      }),
      { format: 'mcode' }
    ).usage,
    { input_tokens: 4, output_tokens: 2, cached_input_tokens: 1, reasoning_tokens: undefined }
  )
  assert.equal(
    parseCli(
      JSON.stringify([
        { type: 'message', role: 'assistant', content: 'thinking' },
        {
          type: 'result',
          subtype: 'success',
          is_error: false,
          result: 'b',
          usage: { input_tokens: 6092, output_tokens: 30 },
        },
      ]),
      { format: 'codebuddy' }
    ).text,
    'b'
  )
  assert.equal(
    parseCli(
      [
        JSON.stringify({ type: 'item.completed', item: { type: 'agent_message', text: 't' } }),
        JSON.stringify({ type: 'turn.completed', usage: { input_tokens: 5 } }),
      ].join('\n'),
      { format: 'trae' }
    ).text,
    't'
  )
  assert.throws(() => parseCli('not json', { format: 'qoder' }), /格式错误/)
  assert.throws(
    () => parseCli(JSON.stringify({ is_error: true, error: 'Not logged in' }), { format: 'qoder' }),
    /Not logged in/
  )
})
test('扫描为 Node 类 CLI 保存独立入口，不共用全局路径去重', () => {
  let root = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-cli-scan-')),
    home = path.join(root, 'home'),
    nodeDir = path.join(root, 'node'),
    npm = path.join(root, 'npm'),
    qoder = path.join(home, '.qoder/bin/qodercli'),
    mcode = path.join(home, '.minimax-code/releases/1.0.0/node_modules/@minimax-ai/code'),
    codebuddy = path.join(npm, 'node_modules/@tencent-ai/codebuddy-code/bin')
  for (let d of [qoder, mcode, codebuddy, nodeDir]) fs.mkdirSync(d, { recursive: true })
  fs.writeFileSync(path.join(nodeDir, 'node.exe'), '')
  fs.writeFileSync(path.join(qoder, 'qodercli.exe'), '')
  fs.writeFileSync(path.join(home, '.minimax-code/current'), '1.0.0')
  fs.writeFileSync(path.join(mcode, 'cli.js'), '')
  fs.writeFileSync(path.join(codebuddy, 'codebuddy'), '')
  let s = require('../core/store.cjs').open(path.join(root, 'data'))
  require('../core/registry.cjs')
    .registry(s)
    .scan(
      {
        USERPROFILE: home,
        LOCALAPPDATA: path.join(home, 'AppData/Local'),
        APPDATA: path.join(home, 'AppData/Roaming'),
        ProgramFiles: path.join(root, 'Program Files'),
        PATH: nodeDir,
        npm_config_prefix: npm,
      },
      [path.join(root, 'empty')]
    )
  let rows = s.all(
    "select a.name,i.path,i.entry from provider_accounts a join providers p on p.id=a.provider_id join tool_instances i on i.account_id=a.id where p.adapter='cli' order by a.name"
  )
  assert.equal(rows.length, 3)
  let mini = rows.find((x) => x.name === 'MiniMax Code CLI')
  let buddy = rows.find((x) => x.name === 'CodeBuddy CLI')
  assert.equal(path.basename(mini.path), 'node.exe')
  assert.equal(path.basename(buddy.path), 'node.exe')
  assert.notEqual(mini.entry.toLowerCase(), buddy.entry.toLowerCase())
  assert.ok(mini.entry.endsWith(path.join('@minimax-ai/code', 'cli.js')))
  assert.ok(buddy.entry.endsWith(path.join('codebuddy-code', 'bin', 'codebuddy')))
  assert.equal(rows.find((x) => x.name === 'Qoder CLI').entry, '')
  s.db.close()
  fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
})
test('CLI 最小验证成功后启用默认模型并记录用量，失败则退出调度', async (t) => {
  let root = fs.mkdtempSync(path.join(os.tmpdir(), 'acc-cli-probe-')),
    entry = path.join(root, 'fixture.cjs'),
    log = path.join(root, 'calls.jsonl')
  fs.writeFileSync(
    entry,
    `const fs=require('fs');let input='';process.stdin.on('data',d=>input+=d);process.stdin.on('end',()=>{
      fs.appendFileSync(${JSON.stringify(log)},JSON.stringify({args:process.argv.slice(2),input})+'\\n');
      if(process.argv.includes('--list-models')){console.log('MODEL\\nAuto\\nOther');return}
      if(process.argv.includes('--fail-fixture')){console.log(JSON.stringify({status:'failed',error:{message:'insufficient balance (1008)'}}));process.exit(4)}
      console.log(JSON.stringify({result:'OK',usage:{input_tokens:7,output_tokens:2}}));
    })`
  )
  let s = require('../core/store.cjs').open(path.join(root, 'data')),
    api = {},
    records = []
  require('../core/connect.cjs')({
    s,
    api,
    reg: require('../core/registry.cjs').registry(s),
    secret: () => '',
    confirm: () => true,
    record: (m, r) => records.push({ model: m.name, usage: r.usage }),
  })
  let id = api.add({
    name: 'Qoder CLI',
    adapter: 'cli',
    exe: process.execPath,
    entry,
    config: {
      cliKind: 'qoder',
      format: 'qoder',
      defaultModel: 'Auto',
      entry,
      args: ['--print'],
      probeArgs: ['--list-models'],
      authProbe: true,
    },
  })
  let models = await api.probe({ id })
  assert.deepEqual(models, ['Auto', 'Other'])
  let account = s.one('select status,auto,error from provider_accounts where id=?', id)
  assert.equal(account.status, '已连接')
  assert.equal(account.auto, 1)
  assert.equal(s.one("select enabled from provider_models where account_id=? and name='Auto'", id).enabled, 1)
  assert.equal(
    s.one("select enabled from provider_models where account_id=? and name='Other'", id).enabled,
    0
  )
  assert.deepEqual(records, [{ model: 'Auto', usage: { input_tokens: 7, output_tokens: 2 } }])
  let calls = fs.readFileSync(log, 'utf8').trim().split('\n').map(JSON.parse)
  assert.ok(calls[0].args.includes('--list-models'))
  assert.ok(calls[1].args.includes('--model') && calls[1].args.includes('Auto'))
  assert.equal(calls[1].input, '只回复 OK，不要使用任何工具。')
  s.run('update provider_accounts set auto=1,status=? where id=?', '已连接', id)
  s.run(
    "update provider_accounts set config=json_set(config,'$.args',json_array('--print','--fail-fixture')) where id=?",
    id
  )
  await assert.rejects(() => api.probe({ id }), /insufficient balance/)
  let failed = s.one('select status,auto,error from provider_accounts where id=?', id)
  assert.equal(failed.status, '异常')
  assert.equal(failed.auto, 0)
  assert.match(failed.error, /insufficient balance/)
  t.after(() => {
    s.db.close()
    fs.rmSync(root, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 })
  })
})
