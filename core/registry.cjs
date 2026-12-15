const fs = require('node:fs'),
  os = require('node:os'),
  path = require('node:path')
// 这些参数只把 CLI 当作一次性文本后端：禁用或限制内置工具，不恢复历史会话。
const cliPresets = {
  qoder: {
    kind: 'qoder',
    format: 'qoder',
    defaultModel: 'Auto',
    args: [
      '--print',
      '--output-format',
      'json',
      '--no-session-persistence',
      '--tools',
      '',
      '--strict-mcp-config',
    ],
    probeArgs: ['--list-models'],
  },
  trae: {
    kind: 'trae',
    format: 'trae',
    defaultModel: 'CLI 默认',
    args: [
      'exec',
      '--json',
      '--ephemeral',
      '--ignore-user-config',
      '--skip-git-repo-check',
      '--sandbox',
      'read-only',
      '--permission-mode',
      'default',
      '--color',
      'never',
      '--output-last-message',
      '{lastMessage}',
      '-',
    ],
    probeArgs: ['login', 'status'],
  },
  mcode: {
    kind: 'mcode',
    format: 'mcode',
    defaultModel: 'CLI 默认',
    args: ['exec', '--output-format', 'json', '--input', '-', '--max-steps', '1'],
  },
  codebuddy: {
    kind: 'codebuddy',
    format: 'codebuddy',
    defaultModel: 'CLI 默认',
    args: ['-p', '--output-format', 'json', '--no-session-persistence', '--tools', '', '--max-turns', '1'],
  },
}
const catalog = {
  OpenAI: ['openai', 'https://api.openai.com/v1'],
  Anthropic: ['anthropic', 'https://api.anthropic.com/v1'],
  Gemini: ['gemini', 'https://generativelanguage.googleapis.com/v1beta'],
  DeepSeek: ['openai', 'https://api.deepseek.com'],
  GLM: ['openai', 'https://open.bigmodel.cn/api/paas/v4'],
  '百炼 · 通义千问': ['openai', 'https://dashscope.aliyuncs.com/compatible-mode/v1'],
  豆包: ['openai', 'https://ark.cn-beijing.volces.com/api/v3'],
  Moonshot: ['openai', 'https://api.moonshot.cn/v1'],
  MiniMax: ['openai', 'https://api.minimaxi.com/v1'],
  SiliconFlow: ['openai', 'https://api.siliconflow.cn/v1'],
  OpenRouter: ['openai', 'https://openrouter.ai/api/v1'],
  Groq: ['openai', 'https://api.groq.com/openai/v1'],
  'NVIDIA NIM': ['openai', 'https://integrate.api.nvidia.com/v1'],
  Ollama: ['local', 'http://127.0.0.1:11434/v1'],
  'LM Studio': ['local', 'http://127.0.0.1:1234/v1'],
  ChatGPT: ['web', 'https://chatgpt.com'],
  Claude: ['web', 'https://claude.ai'],
  'Gemini Web': ['web', 'https://gemini.google.com'],
  Perplexity: ['web', 'https://www.perplexity.ai'],
}
// 桌面版 Codex（MSIX）自带命令行核心，目录名含版本号，更新后会变化
function codexDesktop(env = process.env) {
  let root = path.join(env.ProgramFiles || 'C:/Program Files', 'WindowsApps')
  try {
    return fs
      .readdirSync(root)
      .filter((d) => /^OpenAI\.Codex_[\d.]+_x64__\w+$/.test(d))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))
      .map((d) => path.join(root, d, 'app', 'resources', 'codex.exe'))
  } catch {
    return []
  }
}
// 启动脚本不能直接运行，解析它指向的真实 .exe（可经同目录的另一脚本转发）
function realExe(cmd, depth = 0) {
  try {
    let text = fs.readFileSync(cmd, 'utf8'),
      exe = text.match(/%~dp0([^"%\r\n]+\.exe)/i)
    if (exe) return path.resolve(path.dirname(cmd), exe[1])
    let next = text.match(/%~dp0([^"%\r\n]+\.cmd)/i)
    if (next && depth < 2) return realExe(path.resolve(path.dirname(cmd), next[1]), depth + 1)
  } catch {}
  return ''
}
function findNode(env) {
  let dirs = (env.PATH || '').split(';').filter((x) => path.isAbsolute(x))
  dirs.push(
    path.join(env.ProgramFiles || 'C:/Program Files', 'nodejs'),
    path.join(env.LOCALAPPDATA || '', 'Programs/nodejs'),
    path.join(env.APPDATA || '', 'npm')
  )
  for (let dir of [...new Set(dirs.filter(Boolean))]) {
    let exe = path.join(dir, 'node.exe')
    if (fs.existsSync(exe)) return exe
  }
  return ''
}
function traeRelease(home) {
  let root = path.join(home, 'AppData/Local/TraeCLI/releases')
  try {
    let dir = fs
      .readdirSync(root)
      .filter((d) => fs.existsSync(path.join(root, d, 'traex.exe')))
      .sort((a, b) => b.localeCompare(a, undefined, { numeric: true }))[0]
    return dir ? path.join(root, dir, 'traex.exe') : ''
  } catch {
    return ''
  }
}
function cliDefinitions(env, node) {
  const home = env.USERPROFILE || os.homedir(),
    local = env.LOCALAPPDATA || path.join(home, 'AppData/Local'),
    appData = env.APPDATA || path.join(home, 'AppData/Roaming'),
    npm = env.npm_config_prefix || path.join(appData, 'npm'),
    mcodeRoot = path.join(home, '.minimax-code'),
    codeBuddy = path.join(npm, 'node_modules/@tencent-ai/codebuddy-code/bin/codebuddy')
  let mcodeVersion = ''
  try {
    mcodeVersion = fs.readFileSync(path.join(mcodeRoot, 'current'), 'utf8').trim()
  } catch {}
  if (!/^[\w.-]+$/.test(mcodeVersion)) mcodeVersion = ''
  return [
    {
      name: 'Qoder CLI',
      exe: [path.join(home, '.qoder/bin/qodercli/qodercli.exe')],
      ...cliPresets.qoder,
      authProbe: true,
    },
    {
      name: 'Qoder CLI CN',
      exe: [path.join(home, '.qoder-cn/bin/qoderclicn/qoderclicn.exe')],
      ...cliPresets.qoder,
      authProbe: true,
    },
    {
      name: 'TRAE CLI',
      exe: [path.join(local, 'Programs/TraeCLI/bin/traex.exe'), traeRelease(home)],
      ...cliPresets.trae,
      authProbe: true,
    },
    {
      name: 'MiniMax Code CLI',
      exe: [node],
      entry: mcodeVersion
        ? path.join(mcodeRoot, 'releases', mcodeVersion, 'node_modules/@minimax-ai/code/cli.js')
        : '',
      ...cliPresets.mcode,
    },
    {
      name: 'CodeBuddy CLI',
      exe: [node],
      entry: codeBuddy,
      ...cliPresets.codebuddy,
    },
  ]
}
function registry(s) {
  const { run, one, event } = s
  for (let k of [
    'openai',
    'local',
    'anthropic',
    'gemini',
    'cli',
    'mcp',
    'web',
    'http',
    'ide',
    'newapi',
    'trained',
  ])
    run('insert or ignore into provider_adapters values(?,?)', k, '{}')
  function add({
    name,
    adapter,
    url = '',
    config = {},
    permissions = {},
    auto = false,
    exe,
    entry = '',
    provider = name,
  }) {
    if (!name?.trim()) throw Error('请输入名称')
    run('insert or ignore into providers(name,adapter) values(?,?)', provider, adapter)
    let p = one('select * from providers where name=?', provider)
    if (p.adapter !== adapter) throw Error('同名平台协议不一致，请更换名称')
    let id = run(
      'insert into provider_accounts(provider_id,name,url,config,permissions,auto) values(?,?,?,?,?,?)',
      p.id,
      name,
      url.trim().replace(/\/$/, ''),
      JSON.stringify(config),
      JSON.stringify(permissions),
      +auto
    ).lastInsertRowid
    if (exe) run('insert into tool_instances(account_id,path,entry) values(?,?,?)', id, exe, entry)
    event('资产', name + ' 已添加')
    return id
  }
  function scan(env = process.env, searchRoots) {
    const roots = (
      searchRoots || [env.LOCALAPPDATA + '/Programs', env.ProgramFiles, env.LOCALAPPDATA, 'D:/', 'C:/']
    ).filter(Boolean)
    let count = 0
    for (let name of [
      'Codex',
      'Claude',
      'Gemini',
      'Aider',
      'OpenCode',
      'Ollama',
      'Cursor',
      'Trae',
      'Trae CN',
      'TRAE SOLO',
      'TRAE SOLO CN',
      'Qoder',
      'Qoder CN',
      'Windsurf',
      'Doubao',
      'WorkBuddy',
      'Yuanbao',
      'MiniMax Code',
      'StepClaw',
      'AionUi',
      'LM Studio',
    ]) {
      let options = [
        ...(env.PATH || '')
          .split(';')
          .filter((x) => path.isAbsolute(x))
          .flatMap((x) => ['.exe', '.cmd'].map((ext) => path.join(x, name + ext))),
        ...roots.map((r) => path.join(r, name, name + '.exe')),
      ]
      if (name === 'OpenCode')
        options.unshift(path.join(env.APPDATA || '', 'npm/node_modules/opencode-ai/bin/opencode.exe'))
      if (name === 'Codex') options.push(...codexDesktop(env))
      let [adapter, url] =
        catalog[name]?.[0] === 'local'
          ? catalog[name]
          : [['Codex', 'Claude', 'Gemini', 'Aider', 'OpenCode'].includes(name) ? 'cli' : 'ide', '']
      let exe = options.find((x) => fs.existsSync(x))
      if (!exe) continue
      if (adapter === 'ide' && exe.endsWith('.cmd')) exe = realExe(exe) || exe
      exe = fs.realpathSync(exe)
      if (one("select * from tool_instances where path=? collate nocase and entry=''", exe)) continue
      // 桌面版 Codex 更新后路径变化；启动脚本解析出真实 .exe 后也要更新已有账户，避免重复
      let old = one(
        'select i.account_id,i.path from tool_instances i join provider_accounts a on a.id=i.account_id join providers p on p.id=a.provider_id where a.name=? and p.name=?',
        name,
        name + ' (本机)'
      )
      if (old) {
        if (old.path !== exe) run('update tool_instances set path=? where account_id=?', exe, old.account_id)
        continue
      }
      let id = add({
        name,
        adapter,
        exe,
        url,
        provider: name + ' (本机)',
        config: {
          args:
            name === 'Codex'
              ? [
                  'exec',
                  '--ignore-user-config',
                  '--ephemeral',
                  '--skip-git-repo-check',
                  '--sandbox',
                  'read-only',
                  '--json',
                  '-',
                ]
              : name === 'OpenCode'
                ? ['run', '--format', 'json']
                : [],
          codex: name === 'Codex',
        },
      })
      run("update provider_accounts set status='已发现' where id=?", id)
      count++
    }
    let node = findNode(env)
    let definitions = cliDefinitions(env, node)
    let workBuddy = one(
      "select i.path from tool_instances i join provider_accounts a on a.id=i.account_id where a.name='WorkBuddy'"
    )?.path
    if (workBuddy) {
      let entry = path.join(path.dirname(workBuddy), 'resources/app.asar.unpacked/cli/bin/codebuddy')
      if (fs.existsSync(path.resolve(path.dirname(entry), '../dist/codebuddy.js')))
        definitions.push({
          ...cliPresets.codebuddy,
          name: 'WorkBuddy Code CLI',
          exe: [node],
          entry,
        })
    }
    for (let d of definitions) {
      let exe = d.exe.find((x) => x && fs.existsSync(x))
      if (!exe || (d.entry && !fs.existsSync(d.entry))) continue
      exe = fs.realpathSync(exe)
      let entry = d.entry ? fs.realpathSync(d.entry) : ''
      let old = one(
        'select i.account_id,i.path,i.entry from tool_instances i join provider_accounts a on a.id=i.account_id join providers p on p.id=a.provider_id where a.name=? and p.name=?',
        d.name,
        d.name + ' (本机)'
      )
      let config = {
        args: d.args,
        format: d.format,
        cliKind: d.kind,
        defaultModel: d.defaultModel,
        entry,
        ...(d.probeArgs ? { probeArgs: d.probeArgs, authProbe: true } : {}),
      }
      if (old) {
        if (old.path !== exe || (old.entry || '') !== entry)
          run('update tool_instances set path=?,entry=? where account_id=?', exe, entry, old.account_id)
        try {
          let custom = JSON.parse(
            one('select config from provider_accounts where id=?', old.account_id).config
          )
          run(
            'update provider_accounts set config=? where id=?',
            JSON.stringify({ ...config, model: custom.model || '' }),
            old.account_id
          )
        } catch {}
        continue
      }
      if (
        one('select 1 from tool_instances where path=? collate nocase and entry=? collate nocase', exe, entry)
      )
        continue
      let id = add({
        name: d.name,
        adapter: 'cli',
        exe,
        entry,
        provider: d.name + ' (本机)',
        config,
      })
      run("update provider_accounts set status='已发现' where id=?", id)
      count++
    }
    event('扫描', '本机扫描完成，新增 ' + count + ' 个工具')
    return count
  }
  return { add, scan, catalog }
}
module.exports = { registry, realExe, cliPresets }
